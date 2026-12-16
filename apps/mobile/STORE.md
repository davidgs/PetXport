# Putting the PetXport apps in the stores

What is left to do by hand, in order. Nothing here contains a secret; the key files named
below go on the server only and never into this repository.

## 1. Notifications

### iPhone

1. developer.apple.com > Certificates, Identifiers & Profiles > Identifiers > `org.petxport.app`:
   tick **Push Notifications** and **Associated Domains**.
2. Keys > **+** > tick *Apple Push Notifications service (APNs)*. Download the `.p8` file (Apple
   offers it once) and note the 10-character Key ID.
3. Copy the file to the server, readable only by the user the service runs as, and add to `.env`:

   ```
   APNS_KEY_FILE=/path/to/AuthKey_XXXXXXXXXX.p8
   APNS_KEY_ID=XXXXXXXXXX
   ```

4. Restart the service. Its start-up line then reads `app notifications: iPhone`.

A build run from Xcode and a build from TestFlight or the App Store register with different Apple
services. The server works out which one each phone uses on the first delivery; nothing to set.

### Android

1. console.firebase.google.com > create a project (Analytics can stay off) > add an Android app
   with package name `org.petxport.app`.
2. Download `google-services.json` into `apps/mobile/android/app/`. It is git-ignored. Without it
   the app builds and runs, but cannot register for notifications.
3. Project settings > Service accounts > **Generate new private key**. Copy that JSON file to the
   server the same way as the Apple key and add to `.env`:

   ```
   FCM_SERVICE_ACCOUNT_FILE=/path/to/firebase-service-account.json
   ```

4. Restart the service. The start-up line then includes `Android`.

## 2. Links that open the app

iPhone needs nothing more: the site already names the app at
`/.well-known/apple-app-site-association`.

Android needs the fingerprint of the certificate the app is signed with. After the first upload,
Play Console > Setup > App signing shows the *SHA-256 certificate fingerprint* of the app signing
key. Add it to the server's `.env` (comma-separate more than one, for example to add your upload
or debug key) and restart:

```
ANDROID_CERT_FINGERPRINTS=AB:CD:…
```

`https://petxport.org/.well-known/assetlinks.json` then answers, and links to `/app`, `/o/…`,
`/invite/…`, `/reset/…` and `/verify/…` open the app. Public pages (the home page, the "drivers
needed" share pages, privacy and terms) stay in the browser on purpose.

## 3. Building for the stores

```bash
cd apps/mobile && npx cap sync
```

- **iPhone:** `npx cap open ios`, choose *Any iOS Device*, Product > Archive, Distribute App >
  App Store Connect. Xcode switches the notification entitlement to production by itself.
- **Android:** `npx cap open android`, Build > Generate Signed App Bundle. Set `versionCode` and
  `versionName` in `android/app/build.gradle` for each upload.

## 4. Store listing

For Apple, every field in the order App Store Connect asks for it, with the screenshots, is in
[store/APP_STORE.md](store/APP_STORE.md).
The same for Google, with the icon, feature graphic and Android screenshots, is in
[store/PLAY_STORE.md](store/PLAY_STORE.md).

**Name:** PetXport

**Subtitle / short description (under 30 / 80 characters):**
Volunteer pet transport relays

**Description:**

> PetXport helps animal rescues move pets to safety, one leg at a time.
>
> A long trip is split into legs of about two hours. Volunteer drivers each take one, meeting
> the next driver at a hand-off point along the way.
>
> For drivers
> • See the legs that need a driver and offer to take one
> • Your leg on the map, with hand-off places and times
> • Who you are meeting, with their picture and vehicle
> • Team chat for each transport
> • Share your position with the team while you drive, if you choose to
> • Notifications when drivers are needed and when you are confirmed
>
> For coordinators
> • Plan a transport and let PetXport split the route into legs
> • Keep your roster of volunteer drivers
> • Ask for volunteers, confirm offers and build the itinerary
> • Share a "drivers needed" page to reach new volunteers
>
> PetXport is for rescues and their volunteers. You need an invitation from a rescue that uses
> PetXport, or you can offer to drive from a rescue's "drivers needed" page.

**Keywords:** rescue, pet transport, dog rescue, volunteer, driver, relay, animal shelter, foster

**Category:** Lifestyle (Apple); Travel & Local or Lifestyle (Google). **Price:** free.
**Age rating:** 4+ / Everyone. The team chat is user-generated content shown only to members of
the same transport; say so if the questionnaire asks.

**Privacy policy:** https://petxport.org/privacy  **Support:** https://petxport.org

## 5. Privacy questionnaires

The same answers serve Apple's *App Privacy* and Google's *Data safety*. Nothing is used for
tracking or advertising, and nothing is sold. Everything is linked to the person's account and
used for the app's own function only.

| Data | Collected | Notes |
|---|---|---|
| Name, email, phone number | Yes | Account and contact between drivers |
| Home address or town | Yes | Optional; to suggest nearby legs |
| Precise location | Yes | Only while the app is open and the driver switches sharing on |
| Photos | Yes | Optional pictures of the person, animals and hand-offs |
| Messages | Yes | Transport team chat |
| Device ID | Yes | The notification address Apple or Google gives the phone |
| Usage data, diagnostics, advertising data | No | The visitor counter on the website is switched off inside the apps |

Data is sent over HTTPS. People can delete their account in the app: My profile > Sign-in
security > Manage > Delete my account. Google also asks for a web address for this:
https://petxport.org/delete-my-data (works without logging in).

## 6. An account for the reviewers

Both stores ask for a log-in they can use. Do not give them a real rescue.

A script creates it for you: a rescue called "Review Rescue" with one admin, four made-up
drivers and a transport with a confirmed leg, two offers waiting and some chat. It emails and
texts nobody.

1. Pick an email address you receive mail at that has no PetXport account yet.
2. On the server, from the app's folder, as the app's user:

   ```
   NODE_ENV=production node apps/api/dist/review-account.js reviewer@example.org
   ```

3. On https://petxport.org/login choose "Forgot your password?", enter that address, and set a
   password from the email. Leave two-step sign-in off for this account.
4. Put that email address and password into App Store Connect > App Review Information and Play
   Console > App content > App access.

The transport is dated 120 days after the script runs. If a review happens later than that,
log in as the admin and move its date forward. Running the script again does nothing while
the rescue exists.

**Note for Apple's reviewer** (App Review Information > Notes):

> PetXport is used by animal rescue organizations to coordinate volunteer drivers. Anyone can
> create an account, but an account only sees a rescue's transports after that rescue invites
> or approves them. The account supplied belongs to a demonstration rescue. The app uses notifications (new requests
> for drivers, confirmations, chat), the camera and photo library (pictures of animals and
> hand-offs) and location while in use (the driver's position on the route map, shared with the
> transport team only when the driver switches it on). Accounts can be deleted in the app under
> My profile > Sign-in security > Manage > Delete my account.

## Not built

**Sharing location with the screen off.** Location sharing works while the app is open, as on
the website. Carrying on in the background needs "Always" location permission and a background
mode on iPhone and a separate background-location declaration with a video on Google Play; both
stores review that closely and it commonly delays a first approval. Worth adding as an update
once the apps are in the stores.
