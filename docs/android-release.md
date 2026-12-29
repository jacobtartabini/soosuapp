# Android release checklist (SOOSU)

You need a Mac with Android Studio, and about 15 minutes with someone else's Android phone. Google's rules below were checked on 28 December 2026.

## 1. Choose the Google Play account

One-time US$25 fee either way.

| | Personal account | Organization account |
| --- | --- | --- |
| Paperwork | Your own ID | The club or a parent organization needs a free D-U-N-S number (up to 30 days) |
| Real phone check | Yes: Android 10 or newer, not an emulator | Not listed as required |
| Closed test before launch | 12 testers, opted in for 14 days in a row | Not required |

Ask Special Olympics Ohio or Ohio State first whether they have an account that can publish the app. Otherwise a personal account is the simplest route. The app can be transferred to another account later.

For the phone check, borrow a phone, install the **Play Console** app, sign in as the account owner, and tap Verify. Then sign out and remove your Google account from that phone.

## 2. Set up the Mac

1. Install Android Studio and accept the default SDK. It includes the Java version the build needs.
2. Run `npm run cap:android`. It builds the app and opens the project.
3. In Device Manager, create a Pixel phone with Android 16 (API 36) and press Run. This is a full simulated phone, so daily testing doesn't need a real one.
4. For real hardware, Device Manager can also stream a remote phone through Firebase. The free minutes are limited.

## 3. Before the first upload

- [ ] **App ID** `com.jacobtartabini.soosuapp`: it can never change after the first upload.
- [ ] **Google sign-in** (optional): set `VITE_GOOGLE_WEB_CLIENT_ID` in `.env` and create an Android OAuth client (see `sign-in-setup.md`). Add the SHA-1 of **both** the upload key and Google's own app signing key (Play Console > App integrity). With only the upload key, sign-in fails for people who install from the store. The button stays hidden until the ID is set.
- [ ] **Apple sign-in**: on Android it opens in a browser. Test it, or it's a dead end for reviewers.
- [ ] **Email sign-up**: confirm the link in the email reopens the app.
- [ ] **Delete-account web page**: Google wants a public link, usable without the app, that names the app and explains how to delete an account. The in-app button already exists; the page doesn't.
- [ ] **Privacy policy**: publish the updated text in `privacy-policy-draft.md`, which covers the app.

## 4. Build the upload file

1. In `android/app/build.gradle`, raise `versionCode` by 1 for every upload, and set `versionName` (such as 1.0.1).
2. `npm run cap:sync`
3. Android Studio > Build > Generate Signed App Bundle > Android App Bundle > create a new key the first time > release.
4. Back up the key file and its passwords in a password manager. Git ignores `.jks` and `.keystore` files.

## 5. Play Console

1. Create the app: SOOSU, App, Free. Keep Play App Signing on.
2. Fill in App content: privacy policy, **App access** (give reviewers a working test account), ads (none), content rating, target audience, and Data safety. Match Data safety to the privacy policy.
3. Store listing: 512x512 icon, 1024x500 banner, at least two phone screenshots (take them in the simulated phone), short and full descriptions.
4. Upload the `.aab` file to **Internal testing** first and install it from the link.
5. Personal account: move to **Closed testing**. Invite about 20 people so that 12 stay opted in for 14 days in a row. Then apply for production access and answer Google's questions about the test.
6. Release to **Production**.

## Already set in the project

- Targets Android 16 (API 36), which Google has required for new apps since 31 August 2026.
- App icon, splash screen, and the link that returns people to the app after sign-in.
- Internet is the only permission the app itself asks for.

## Sources

- [Testing requirements for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
- [Device verification](https://support.google.com/googleplay/android-developer/answer/14316361?hl=en)
- [Account types and what each needs](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en)
- [Target API level](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)
- [Remote test phones](https://developer.android.com/studio/run/android-device-streaming)
