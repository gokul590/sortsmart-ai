"""Generate a PBKDF2 password hash for the collection planner .env file."""

from getpass import getpass

from collection_planner import hash_password


def main() -> None:
    password = getpass("Collection account password: ")
    confirmation = getpass("Repeat password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    if len(password) < 12:
        raise SystemExit("Use at least 12 characters.")
    print(hash_password(password))


if __name__ == "__main__":
    main()
