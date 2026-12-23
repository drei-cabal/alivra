# Alivra

An offline Android budget tracker for Philippine pesos. Start with an empty ledger, add an account and enter its opening balance. Use **New entry** to record activity. No account registration or server is required.

## What you can track

- Manage accounts, income, expenses, transfers, loans and repayments.
- Set budgets and savings goals, schedule recurring entries and review spending by category.
- Search transaction history, exchange CSV records and move the full ledger using backups.

Alivra stores amounts in integer centavos and calculates balances from ledger movements. Transfers, opening balances, adjustments and loan principal stay out of income and spending totals.

## Install and update

Open **Releases** and select a version. Download the signed APK and its checksum when available. Follow [the verification guide](DEPLOYMENT.md) before opening the APK on Android. Both ARM64 and x86_64 are supported. Allow installation from your file manager only as needed.

To update, save a private backup under **More → Data → Save backup** and install the newer signed APK over the existing app. Uninstalling can erase your records. Restoring a full backup replaces the current ledger. Check the preview before confirming.

## What's new in 1.5.1

- Appearance groups theme and accent, font and layout, and date and time. Font and date selectors open in themed sheets. The clock defaults to 12-hour and keeps existing explicit choices.
- Parcels separate active and completed orders. Completion requires delivery and full settlement. Deleting a tracker keeps recorded payments and linked PayLater obligations.
- Clear Older History hides records in a confirmed date range and protects the most recent 30 calendar days. Undo is available during the current session. Cleared records remain accessible through Show cleared records.
- Shared spacing and typography are more compact. About lists open-source licenses with offline notices and links to official project sites.

## Earlier changes in 1.5.0

- Find the new Settings hub in More. Customize appearance, the dashboard and navigation, and open privacy, automation and backup controls.
- Choose among five offline fonts and set date and time display formats. Reset appearance, dashboard and navigation independently.
- Preview and arrange widgets and tabs. Choose which tab opens when a session starts.
- Filter and manage Categories from a compact list. Home shows clearer monthly totals and links directly to loan and PayLater lists.
- About Alivra includes version information, release history, privacy details and open-source notices.

## Earlier changes in 1.4.0

- Overview separates included balances, available funds and obligations. Account categories remember individual masking choices, and search explains which amounts are hidden.
- History keeps search, filters, sorting and New entry within reach on narrow screens. New entries follow the active account filter.
- Plans groups related tools. Open a paid shopping receipt to correct its expense. Checkout explains missing selections.
- Date selection, same-day previews and confirmation before discarding edits make entry easier. The lock screen uses theme-aware status icons.

## Earlier changes in 1.3.1

- **Shopping** asks for confirmation before deleting an unfinished session and its items. Discarding a draft leaves account balances and History intact.
- **History** keeps Search, Filters & sort, New Entry, and the record count in view while transactions scroll.
- **Dialogs** follow the Alivra theme for confirmations, warnings, errors, and success notices. Android handles device authentication and file access.
- **Categories** use Delete. Past transactions and budgets retain their categories, and linked schedules pause. Deleting an account category moves its accounts to Uncategorized.

## Earlier changes in 1.3.0

- **Accounts → Manage Categories.** Create, rename, reorder, hide, or delete custom categories. Hidden categories keep their accounts and balances. Deleting a category moves its accounts to Uncategorized.
- **Plans → Parcels.** Track orders, search by product or platform, and see delivery reminders in the app. Record direct payments or link an existing PayLater purchase to share its balance and payment history.
- **Plans → Shopping.** Save unfinished carts, see running totals, and undo the last item removal. Checkout records one expense with an itemized receipt in History.
- **Navigation.** Loans, PayLater, Parcels, and Shopping use consistent lists. Open app settings through **More → Preferences**.

## Earlier changes in 1.2.0

- **PayLater** under Plans tracks purchases by product and provider, due dates, outstanding balances and partial payments. A purchase counts toward spending and budgets once. Paying it reduces cash and the amount owed without creating a second expense.
- **Savings** contributions reserve funds in the chosen account. Withdrawals make them available again. Use a transfer to move money between accounts.
- **Available balances** now protect reserved funds when you spend, transfer money or pay down principal. Check **More → Data → Balance review** for existing shortfalls.
- **Loans** require a destination account when borrowing and a source account when lending. Existing unlinked loans keep their original balances. Each payment can use a different account or **No account** for an external settlement. Enter principal only.
- **History** distinguishes cash movements from savings activity and corrections. Home shows PayLater separately from loans.
- **Backups** support importing formats 2 through 5. New backups use format 5, which older releases cannot read.

## Earlier changes in 1.1.0

- In Accounts, tap the folder to organize accounts into categories. Swipe between tabs or use search across all categories. Tap an account to move it or change **Include in dashboard total**. The Home and Accounts visibility buttons work independently.
- Previously archived accounts return to the active list on upgrade. Review paused schedules before resuming them. Deleting an account preserves its history, removes it from active totals and pauses linked schedules.
- Changes cannot create or worsen negative daily balances. Check flagged accounts for existing deficits. A rejected transaction leaves your records unchanged.
- Full backup format 3 preserves account categories and deletion status. Version 2 backups remain readable and restore archived accounts to the active list. Older versions of Alivra cannot read version 3 backups.

## Privacy

Data stays in local SQLite storage. On Android 11 or later the optional lock accepts the device PIN, pattern or password. After unlocking, the session lasts until the app process ends, including while Alivra is in the background. The lock does not encrypt SQLite or exported files. Keep backups and CSV files private. Never post financial records or screenshots with personal details in an issue.

## Run locally

Use Node.js 24, npm 11, JDK 17 and the Android SDK with platform 37, build tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1. Set JAVA_HOME and ANDROID_HOME to your local installations. No application secrets or environment file are required.

From PowerShell in the repository root, start a disposable Android emulator and run the following commands.

~~~powershell
. ./scripts/android-env.ps1
npm.cmd ci
node node_modules/expo/bin/cli prebuild --platform android --no-install
npm.cmd run android
~~~

Use a native build for the local credential module. For a standalone test APK run ./scripts/test-build.ps1 in PowerShell. It uses a development certificate and cannot update an official installation. Keep test data synthetic.

## Architecture and checks

Expo SDK 58, React Native, React and TypeScript power the interface. Expo Router loads routes from src/app. Screens live in src/screens. The src/ledger directory contains SQLite migrations, validation, calculations and file exchange. The Kotlin module in modules/device-credential implements Android screen authentication. The root android directory is generated.

~~~powershell
npm.cmd run typecheck
npm.cmd test
node node_modules/expo/bin/cli install --check
npm.cmd run bundle -- --max-workers 2
~~~

Tests cover SQLite constraints and transactions, ledger calculations and screen behavior. See [release maintenance](DEPLOYMENT.md) for device checks and distribution.
