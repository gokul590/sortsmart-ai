"""Train SortSmart's three-category MobileNetV2 image classifier."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import tensorflow as tf
from tensorflow import keras

ROOT = Path(__file__).resolve().parent
EXPECTED = {"general", "organic", "recyclable"}
IMAGE_SIZE = (224, 224)


def class_image_counts(folder: Path, class_names: list[str]) -> list[int]:
    return [sum(1 for p in (folder / name).iterdir() if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}) for name in class_names]


def load_dataset(folder: Path, batch_size: int, shuffle: bool, seed: int):
    dataset = keras.utils.image_dataset_from_directory(
        folder,
        labels="inferred",
        label_mode="int",
        image_size=IMAGE_SIZE,
        batch_size=batch_size,
        shuffle=shuffle,
        seed=seed,
    )
    return dataset.prefetch(tf.data.AUTOTUNE), dataset.class_names


def classification_metrics(y_true: np.ndarray, y_pred: np.ndarray, labels: list[str]) -> dict:
    matrix = np.zeros((len(labels), len(labels)), dtype=np.int64)
    for actual, predicted in zip(y_true, y_pred):
        matrix[int(actual), int(predicted)] += 1

    per_class = {}
    f1_values = []
    for index, label in enumerate(labels):
        true_positive = int(matrix[index, index])
        precision_denominator = int(matrix[:, index].sum())
        recall_denominator = int(matrix[index, :].sum())
        precision = true_positive / precision_denominator if precision_denominator else 0.0
        recall = true_positive / recall_denominator if recall_denominator else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        f1_values.append(f1)
        per_class[label] = {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
            "support": recall_denominator,
        }

    accuracy = float(np.trace(matrix) / matrix.sum()) if matrix.sum() else 0.0
    return {
        "accuracy": round(accuracy, 4),
        "macro_f1": round(float(np.mean(f1_values)), 4),
        "class_names": labels,
        "per_class": per_class,
        "confusion_matrix": matrix.tolist(),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train SortSmart with a prepared RealWaste data split.")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--model-dir", type=Path, default=ROOT / "models")
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if args.epochs < 1 or args.batch_size < 1:
        raise SystemExit("--epochs and --batch-size must be positive integers.")

    train_dir = args.data_dir / "train"
    validation_dir = args.data_dir / "validation"
    test_dir = args.data_dir / "test"
    for folder in (train_dir, validation_dir, test_dir):
        if not folder.is_dir():
            raise SystemExit(f"Missing prepared split folder: {folder}. Run prepare_realwaste.py first.")

    tf.keras.utils.set_random_seed(args.seed)
    train_ds, class_names = load_dataset(train_dir, args.batch_size, shuffle=True, seed=args.seed)
    validation_ds, validation_classes = load_dataset(validation_dir, args.batch_size, shuffle=False, seed=args.seed)
    test_ds, test_classes = load_dataset(test_dir, args.batch_size, shuffle=False, seed=args.seed)
    if set(class_names) != EXPECTED:
        raise SystemExit(f"Expected exactly {sorted(EXPECTED)}. Found {class_names}.")
    if validation_classes != class_names or test_classes != class_names:
        raise SystemExit("Train, validation, and test class folders must match in alphabetical order.")

    counts = class_image_counts(train_dir, class_names)
    if any(count == 0 for count in counts):
        raise SystemExit("Every category must have training images.")
    total = sum(counts)
    class_weight = {index: total / (len(class_names) * count) for index, count in enumerate(counts)}

    # The dataset loader supplies RGB pixels in [0, 255]. Rescaling is part of
    # the saved model so inference uses the same preprocessing automatically.
    backbone = keras.applications.MobileNetV2(
        include_top=False,
        weights="imagenet",
        input_shape=(*IMAGE_SIZE, 3),
    )
    backbone.trainable = False

    inputs = keras.Input(shape=(*IMAGE_SIZE, 3), name="waste_image")
    x = keras.layers.RandomFlip("horizontal")(inputs)
    x = keras.layers.RandomRotation(0.06)(x)
    x = keras.layers.RandomZoom(0.08)(x)
    x = keras.layers.Rescaling(1.0 / 127.5, offset=-1)(x)
    x = backbone(x, training=False)
    x = keras.layers.GlobalAveragePooling2D()(x)
    x = keras.layers.Dropout(0.25)(x)
    outputs = keras.layers.Dense(len(class_names), activation="softmax", name="category_probabilities")(x)
    model = keras.Model(inputs, outputs, name="sortsmart_mobilenetv2")
    model.compile(optimizer=keras.optimizers.Adam(learning_rate=1e-3), loss="sparse_categorical_crossentropy", metrics=["accuracy"])

    args.model_dir.mkdir(parents=True, exist_ok=True)
    model_path = args.model_dir / "sortsmart.keras"
    class_names_path = args.model_dir / "class_names.json"
    callbacks = [
        keras.callbacks.EarlyStopping(monitor="val_loss", patience=3, restore_best_weights=True),
        keras.callbacks.ModelCheckpoint(model_path, monitor="val_loss", save_best_only=True),
    ]
    print(f"Training on {total} images; train class counts: {dict(zip(class_names, counts))}")
    model.fit(train_ds, validation_data=validation_ds, epochs=args.epochs, class_weight=class_weight, callbacks=callbacks)
    model.save(model_path)
    class_names_path.write_text(json.dumps(class_names, indent=2) + "\n", encoding="utf-8")

    actual = np.concatenate([labels.numpy() for _, labels in test_ds])
    probabilities = model.predict(test_ds, verbose=1)
    metrics = classification_metrics(actual, np.argmax(probabilities, axis=1), class_names)
    source_metadata_path = args.data_dir / "dataset_source.json"
    source_metadata = json.loads(source_metadata_path.read_text(encoding="utf-8")) if source_metadata_path.exists() else {}
    report = {
        "model": "MobileNetV2 transfer learning; ImageNet weights; input RGB 224x224",
        "evaluation_split": "held-out test split",
        "class_counts_train": dict(zip(class_names, counts)),
        "dataset_source": source_metadata,
        **metrics,
    }
    (args.model_dir / "evaluation.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metrics, indent=2))
    print(f"Saved model to {model_path}")
    print(f"Saved class order to {class_names_path}")
    print(f"Saved held-out evaluation to {args.model_dir / 'evaluation.json'}")


if __name__ == "__main__":
    main()
