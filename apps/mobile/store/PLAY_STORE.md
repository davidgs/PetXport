# Google Play Console: everything to paste

Fields are in the order Play Console asks for them. Text in code blocks is ready to paste.
Items marked **you** need a detail only you have. Play Console renames and moves its menus
often; if a name here is not where it says, search the console for it.

## 1. Create app

| Field | Value |
|---|---|
| App name (30 max) | `PetXport` |
| Default language | English (United States) |
| App or game | App |
| Free or paid | Free (this cannot be changed to paid later) |
| Declarations | Tick both (developer programme policies, US export laws) |

The package name, `org.petxport.app`, is taken from the first bundle you upload and can never
be changed.

## 2. Build and upload

Android Studio must be new enough for the project. Version 2025.1 answers "incompatible
version (AGP 9.4.1)"; update it (Android Studio > Check for Updates) rather than lowering the
version in the project, which the app's framework needs.

```bash
cd apps/mobile && npx cap sync android && npx cap open android
```

1. Build > Generate Signed App Bundle or APK > Android App Bundle.
2. The first time, choose **Create new** for the key store. Keep the file and its passwords
   somewhere safe and outside this repository. This is your *upload key*; Google holds the
   real signing key (Play App Signing, on by default), so a lost upload key can be replaced.
3. Choose the `release` build. The file is `android/app/release/app-release.aab`.
4. Play Console > Testing > Internal testing > Create new release > upload it. Internal
   testing has no review; testers on the email list can install within minutes.
5. Afterwards: Setup (or Test and release) > App signing > copy the **SHA-256 certificate
   fingerprint** of the *app signing key* into `ANDROID_CERT_FINGERPRINTS` in the server's
   `.env` and restart, so that PetXport links open the app.

For each later upload raise `versionCode` in `android/app/build.gradle` (1, 2, 3...).

**Release notes:**

```
First release of PetXport for Android.
```

## 3. Store listing

| Field | Value |
|---|---|
| App name | `PetXport` |
| Short description (80 max, 67 used) | `Plan pet transport relays and find volunteer drivers for every leg.` |
| App category | Productivity |
| Tags | Leave empty, or pick the closest Play offers |
| Email | `support@petxport.org` |
| Website | `https://petxport.org` |
| Phone | Optional; leave empty |
| External marketing | Your choice (**you**) |

**Full description (4000 max):**

```
PetXport helps animal rescues move pets to safety, one leg at a time.

A long trip is split into legs of about two hours. Volunteer drivers each take one, meeting the next driver at a hand-off point along the way.

FOR DRIVERS
• See the legs that need a driver and offer to take one
• Your leg on the map, with hand-off places and times
• Who you are meeting, with their picture and vehicle
• Team chat for each transport
• Share your position with the team while you drive, if you choose to
• Notifications when drivers are needed and when you are confirmed

FOR COORDINATORS
• Plan a transport and let PetXport split the route into legs
• Keep your roster of volunteer drivers
• Ask for volunteers, confirm offers and build the itinerary
• Share a "drivers needed" page to reach new volunteers

PetXport is for rescues and their volunteers. You join a rescue by invitation, or you can offer to drive from a rescue's "drivers needed" page.
```

### Graphics

| Box | File |
|---|---|
| App icon (512 x 512) | `play/icon-512.png` |
| Feature graphic (1024 x 500) | `play/feature-1024x500.png` |
| Phone screenshots (2 to 8) | `screenshots/android-phone-1440x2880/` |

Phone screenshots are 1440 x 2880, taken from the Android app, without transparency. Google
refuses a screenshot whose long side is more than twice its short side, which is why they are
not the phone's full 1440 x 3120. All data is made up. Suggested order:

1. `02-route-map.png`: a driver's leg on the map
2. `01-driver-home.png`: your legs and transports that need drivers
3. `03-open-legs.png`: legs that need a driver, "I can drive this"
4. `04-team-chat.png`: team chat
5. `05-plan-route.png`: a coordinator's whole route with hand-offs
6. `06-driver-roster.png`: the driver roster

Tablet and Chromebook screenshots are optional and none were made. A video is optional.

`creative/make.py` redraws the feature graphic if the wording changes.

## 4. App content (Policy > App content)

| Declaration | Answer |
|---|---|
| Privacy policy | `https://petxport.org/privacy` |
| Ads | No, the app does not contain ads |
| App access | Some functionality is restricted; see below |
| Target audience | 18 and over only. Drivers are adults; picking a younger group brings in the Families rules |
| News app | No |
| Health apps | None of these |
| Financial features | None |
| Government app | No |
| Advertising ID | The app does not use an advertising ID |

### App access

Add one set of instructions:

| Field | Value |
|---|---|
| Name | `Review Rescue admin` |
| Username | `app_review@petxport.org` |
| Password | The one you set through "Forgot your password?" (**you**) |
| Any other information | Below |

```
This account is the admin of a demonstration rescue called "Review Rescue". After logging in, open the transport on the Home tab to see the route map, the legs and the team chat. No one-time code or two-step sign-in is needed. A newly created account starts empty until a rescue invites or approves it.
```

### Content rating questionnaire

| Question | Answer |
|---|---|
| Email | `support@petxport.org` |
| Category | All other app types (utility, productivity, communication) |
| Violence, sexuality, language, controlled substances, gambling | No to all |
| Do users interact or exchange content? | Yes: team chat and photos between members of the same transport |
| Does the app share the user's current location with other users? | Yes, only when the driver switches it on, and only with that transport's team |
| Does the app allow purchases of digital goods? | No |

Expect "Everyone", with a notice that users interact and that location can be shared.

### Data safety

- Does the app collect or share any of the required user data types? **Yes**
- Is all of it encrypted in transit? **Yes**
- Account creation: **Username and password** (passkeys are an extra way to sign in)
- Delete account URL: `https://petxport.org/delete-my-data`
- Can users ask for data to be deleted without deleting the account? **No**

For every type below: **Collected**, **not shared** with third parties, processed not
ephemerally, purpose **App functionality** (plus **Account management** for name and email).

| Google's data type | Required or optional | What it is in PetXport |
|---|---|---|
| Personal info > Name | Required | Account name |
| Personal info > Email address | Required | Log-in and notices |
| Personal info > User IDs | Required | The account |
| Personal info > Address | Optional | Home address or town, to suggest nearby legs |
| Personal info > Phone number | Optional | Contact between drivers, optional texts |
| Location > Precise location | Optional | Only while the app is open and the driver switches sharing on |
| Messages > Other in-app messages | Optional | Team chat |
| Photos and videos > Photos | Optional | Pictures of the person, animals and hand-offs |
| App activity > Other user-generated content | Optional | Vehicle details, notes about animals and transports |
| Device or other IDs | Required | The notification address Google gives the phone |

Not collected: financial info, health, contacts, calendar, files, audio, web browsing, app
interactions, search history, crash logs and diagnostics. The website's visitor counter is
off inside the app.

Sending email, texts and notifications through delivery services counts as using a service
provider, which Google does not class as sharing.

## 5. Countries and testers

- **Countries / regions:** United States to start, the same as on the App Store. Each testing
  track and Production has its own list; set it on each.
- **Internal testing:** up to 100 people by email address. No review. Use it first.
- **Closed testing:** a new *personal* developer account must run a closed test with at least
  12 testers opted in for 14 days in a row before it can ask for Production. Organization
  accounts skip this. The console's Dashboard says whether it applies to you and counts the
  days. If it does, recruit testers early: it is the longest wait in the whole process.
- **Production:** apply once the Dashboard allows; Google asks a few questions about the test.

## 6. Things a reviewer may raise

- **Chat without in-app reporting or blocking.** Google's user-generated content policy expects
  a way to report content and block people inside the app. PetXport's chat is limited to
  invited members of one transport, and abuse can be reported to support@petxport.org, but
  there is no button for it. If Google asks, that is a small feature to add (Apple may ask
  for the same).
- **"Webview" apps.** Google removes apps that only show a website with nothing added. PetXport
  adds notifications and links that open in the app.
- **Notifications** need `google-services.json` in `android/app/` (present on this computer,
  not in the repository) and the Firebase service-account file on the server; see
  [../STORE.md](../STORE.md) section 1.
- **Before sending for review:** set the password for `app_review@petxport.org` and log in once
  in the app to confirm the Review Rescue appears.
