# Android distribution

Alivra runs on the device. A static host cannot run the native SQLite and screen credential modules. GitHub Releases distributes signed APKs alongside versioned source. No backend, hosted builder, web deployment or automatic phone updates are involved.

## Verify a download

In PowerShell, run Get-FileHash against the downloaded APK and compare all 64 hexadecimal digits with the release checksum. With Android build tools on PATH, also run the following command with the downloaded file name.

~~~powershell
apksigner verify --verbose --print-certs Alivra.apk
~~~

Check the signer SHA-256 against scripts/release-sha256.txt from a trusted checkout. Reject unexpected signers, failed verification or mismatched hashes. The application ID is app.alivra.budget.

## Maintain a release

1. Obtain approval for each release. Align app.json, package.json and the lockfile version, and increase the Android version code. Review the diff, including native permissions and dependencies.
2. Run the README checks and npm audit. Review advisories before shipping. Use synthetic data on an isolated device to test fresh install, offline launch, transfers, reports, backup and restore, screen lock and an update over the previous signed build.
3. Build locally with the private release process. Keep the original keystore, passwords and recovery material outside Git and hosted services. Never distribute a development APK. Check package, version, signer, alignment and hash against the tested artifact.
4. Push reviewed public files to main and tag the tested commit with its v-prefixed version. Review all outgoing commits for personal information, credentials and data. Keep local development history separate.
5. Publish the signed APK and SHA-256 checksum on the corresponding GitHub Release. Download them anonymously and repeat verification. Keep earlier releases available. Correct issues with a new version and a higher version code.

A release can be downloaded and installed manually. Do not uninstall to resolve an update failure. Check package, signer and version code first and preserve a backup.
