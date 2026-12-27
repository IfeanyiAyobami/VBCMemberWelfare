# Private backup and recovery | 059

This optional runner works on a private Windows PC, not in Netlify. It is not configured or running until you set it up. Google Drive for desktop can sync the encrypted output to a restricted folder. Sync alone is not proof of recovery; retain independent copies. No secret belongs in the repo, a support chat or a shared drive.

## Prepare once

- Install Node 22.18+ or 24 and the app's locked packages, PostgreSQL client tools matching or newer than the database, tar and OpenSSL 3 with CMS support. Confirm that node, pg_dump, pg_restore, tar and openssl resolve from the task account. The account needs private encrypted local temp space for the full database and attachments plus an unencrypted tar during the run. The tool removes working files on normal completion and handled errors. Check the temp directory after a crash.
- In a separate recovery environment create a passphrase-protected private RSA key and public certificate. Store the key and its passphrase separately offline and test them. Only the public certificate goes to the backup computer. Example command, from a secure recovery directory:

      openssl req -new -x509 -newkey rsa:3072 -keyout private.pem -out public.pem -days 1095

- Configure a PostgreSQL connection service called vbc_backup for the correct project via a local pg_service.conf, using its documented host, database, port, username and TLS verification. Use pgpass for noninteractive credentials. Confirm manually that the service and storage project are the same project, that access covers the required schemas, and that a full pg_dump is permitted. Use a direct or session connection. Keep credentials and config outside the checkout and sync folder. Save the Supabase server key as a single line in a separate owner-only file.
- Create a local file such as C:\VBC-Private\settings.json and replace all placeholders. Destination must be an existing absolute directory outside the repository. Use a dedicated restricted account and protect these files with Windows access controls.

      {
        "project":"YOUR_PROJECT_REF",
        "service":"vbc_backup",
        "keyFile":"C:/VBC-Private/storage-key.txt",
        "recipient":"C:/VBC-Private/public.pem",
        "destination":"G:/My Drive/VBC-Encrypted"
      }

## Run and schedule

From the app folder:

    node tools/backup-059.mjs --config C:\VBC-Private\settings.json

The tool checks expected tables in the PostgreSQL dump and copies storage objects, keeping names and hashes in an encrypted manifest. Run during a quiet period: database and Storage are read sequentially, not in one shared snapshot. This is a logical archive, not a complete hosted-project image. Keep provider configuration, database roles, auth settings, external secrets and deployment settings in a separate recovery plan. If managed tables cannot be read, investigate the failed job; do not count the attempt as a backup.

After confirming a successful test and off-site sync, install the daily 02:00 local task:

    .\tools\install-backup-059.ps1 -Config C:\VBC-Private\settings.json

The task runs only under the signed-in Windows user. Check Task Scheduler's Last Run Result, file timestamp, off-site sync and free space daily. No automatic retention deletion. Keep a second protected copy.

## Restore drill: isolated environment only

Copy the encrypted file and matching .sha256 to a private recovery computer. Substitute the real absolute paths. Use an empty destination. Do not proceed on any nonzero exit status.

    node tools/backup-059.mjs --check C:\Drill\sample.tar.cms
    openssl cms -decrypt -binary -inform DER -in C:\Drill\sample.tar.cms -recip C:\Drill\public.pem -inkey C:\Drill\private.pem -out C:\Drill\sample.tar
    mkdir C:\Drill\Extracted
    tar -xf C:\Drill\sample.tar -C C:\Drill\Extracted
    node tools/backup-059.mjs --verify C:\Drill\Extracted
    pg_restore --list C:\Drill\Extracted\database.dump

Only extract an archive after successful decryption. Review the table list and managed schemas with the database operator. Use a separate compatible staging project with outbound messaging, integrations and scheduled jobs disabled. Restore reviewed data and roles there; use manifest.json to restore the numbered files to their original bucket and path. Check sample photos and flyers, totals for members, attendance and money, administrator and restricted access, latest recoverable time, duration and reminders off. Record the result under My work today → Care actions → Recovery. A checksum pass is not a restore drill. Clean up temporary plaintext and the test project under local retention policy.
