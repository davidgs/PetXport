# App Store Connect: everything to paste

Fields are in the order App Store Connect asks for them. Text in code blocks is ready to
paste. Items marked **you** need a detail only you have.

## 1. New app

| Field | Value |
|---|---|
| Platform | iOS |
| Name | `PetXport` |
| Primary language | English (U.S.) |
| Bundle ID | `org.petxport.app` |
| SKU | `petxport-ios` |
| User access | Full access |

## 2. App information

| Field | Value |
|---|---|
| Subtitle (30 max) | `Volunteer pet transport relays` |
| Primary category | Productivity |
| Secondary category | Lifestyle |
| Content rights | Yes, it contains third-party content (map data from OpenStreetMap, shown with attribution under its open licence), and you have the rights to use it |
| Privacy policy URL | `https://petxport.org/privacy` |
| Licence agreement | Apple's standard agreement |

Productivity matches the category already set in the Xcode project.

## 3. Pricing and availability

- **Price:** Free.
- **Availability:** United States to start. Distances are in miles and text messages are sent
  to US numbers. Add countries later.
- **Trader status (EU Digital Services Act):** only asked if you sell in the EU. **You** answer;
  a free app run by an individual or a non-profit is normally "not a trader".

## 4. Age rating

Answer **None** or **No** to every content question (violence, sexual content, profanity,
drugs, gambling, horror, medical, contests).

| Question | Answer |
|---|---|
| Messaging and chat | Yes. Team chat between members of the same transport |
| User-generated content | Yes. Chat messages and photos of animals and hand-offs |
| Unrestricted web access | No |
| Advertising | No |
| Parental controls / age assurance | No |

Apple works out the rating from these. Expect 4+; the chat answers can raise it.

## 5. App privacy

**Do you collect data from this app?** Yes. For every type below: purpose **App
Functionality** only, **linked to the user**, **not used for tracking**.

| Apple's data type | What it is in PetXport |
|---|---|
| Contact Info > Name | Account name |
| Contact Info > Email Address | Log-in and notices |
| Contact Info > Phone Number | Contact between drivers, optional texts |
| Contact Info > Physical Address | Optional home address or town, to suggest nearby legs |
| Location > Precise Location | Only while the app is open and the driver switches sharing on |
| User Content > Photos or Videos | Optional pictures of the person, animals and hand-offs |
| User Content > Emails or Text Messages | Team chat messages |
| User Content > Other User Content | Vehicle details, notes about animals and transports |
| Identifiers > User ID | The account |
| Identifiers > Device ID | The notification address Apple gives the phone |

Not collected: health, financial, contacts, browsing or search history, purchases, usage
data, diagnostics, advertising data. The website's visitor counter is off inside the app.

## 6. Version 1.0

**Promotional text (170 max):**

```
Move rescue pets to safety, one leg at a time. Plan the route, find volunteer drivers for each leg, and keep the whole team in touch along the way.
```

**Description:**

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

**Keywords (100 max, 96 used):**

```
rescue,pet transport,dog,volunteer,driver,relay,shelter,foster,animal,adoption,cat,carpool,route
```

| Field | Value |
|---|---|
| Support URL | `https://petxport.org` |
| Marketing URL | `https://petxport.org` |
| Version | `1.0` |
| Copyright | `2026 ` followed by your name or the organization's (**you**) |
| Sign-in required | Yes |

Support questions go to support@petxport.org, which is on the privacy and terms pages.

### Screenshots

In [screenshots/](screenshots/), ready to upload: correct sizes, no transparency, status bar
set to 9:41 with full battery. All data is made up.

**iPhone.** The same six pictures at each size Apple accepts, in folders named by pixel size.
A slot only takes its own sizes and answers "File dimensions are invalid" to any other, so
match the folder to the slot showing in App Store Connect:

| Slot | Folder |
|---|---|
| 6.3" Display (the required one per Apple's current table) | `iphone-1179x2556/`, or `iphone-1206x2622/` |
| 6.5" Display | `iphone-1284x2778/` |
| 6.9" Display | `iphone-1290x2796/` |

One slot is enough; Apple scales the rest. Suggested order:

1. `02-route-map.png`: a driver's leg on the map
2. `01-driver-home.png`: your legs and transports that need drivers
3. `03-your-leg.png`: leg details, directions, "I can drive this"
4. `04-team-chat.png`: team chat
5. `06-plan-route.png`: a coordinator's whole route with hand-offs
6. `05-driver-roster.png`: the driver roster

**iPad 13" slot** (2064 x 2752). Required, because the app is built for iPad as well:

1. `ipad-2064x2752/01-plan-route.png`: route, legs and offers side by side
2. `ipad-2064x2752/02-team-chat.png`: team chat
3. `ipad-2064x2752/03-driver-roster.png`: the driver roster

Smaller iPhone and iPad sizes are filled in by Apple from these.

### Creative assets (the banner on the product page and in search)

Shown on iOS 27 and later. Without a search asset, search results show the screenshots.
In [creative/](creative/):

| Upload box | File | What it says |
|---|---|---|
| Search results | `search-3840x2560.png` | "Relay rescue pets to safety, one leg at a time." beside the route map and the team chat in two phones |
| Product page header | `header-3840x1646.png` | "Every leg gets them closer to home." over a relay route with numbered hand-offs |

There is no universal image: its safe area is too small to hold a headline and the app's
screens. The wording and the main phone sit inside each asset's safe area; the second phone
and the route are background that some devices crop. Check both in App Store Connect's
preview. `make.py` redraws them if the wording changes.

Apple's rules for these: no prices, web addresses or copyright symbols, no other platforms'
logos, and text should be a short phrase.

## 7. App Review information

| Field | Value |
|---|---|
| User name | `app_review@petxport.org` |
| Password | The one you set through "Forgot your password?" (**you**) |
| Contact first and last name, phone, email | **You** |

**Notes:**

```
PetXport is used by animal rescue organizations to coordinate volunteer drivers who relay pets over long distances.

The account supplied is the admin of a demonstration rescue called "Review Rescue". It has four sample drivers and one transport with a confirmed leg, two offers waiting and some team chat. Open the transport from the Home tab to see the route map, the legs and the chat.

Anyone can create an account in the app, but an account only sees a rescue's transports after that rescue invites or approves them, which is why a new account starts empty.

Permissions:
- Notifications: new requests for drivers, confirmations and chat messages.
- Camera and photo library: pictures of animals and hand-offs.
- Location while in use: the driver's position on the route map, shared with the transport team only when the driver switches it on. Nothing is collected in the background.

Team chat is private to the coordinators and confirmed drivers of one transport. Members are invited by the rescue, and a coordinator can remove a member. Abuse can be reported to support@petxport.org.

Accounts can be deleted in the app: My profile > Sign-in security > Manage > Delete my account.

The app has no purchases, subscriptions or advertising.
```

**Export compliance:** nothing to answer. The app declares that it uses only standard
encryption (`ITSAppUsesNonExemptEncryption` is false in Info.plist).

## 8. TestFlight (external testers)

External testing needs a short Beta App Review. It does not need screenshots.

**Test Information > Beta App Description:**

```
PetXport helps animal rescues move pets to safety by relay. A long trip is split into legs of about two hours, and volunteer drivers each take one. Coordinators plan the route and confirm drivers; drivers see their leg on the map, get notifications and chat with the team.
```

| Field | Value |
|---|---|
| Feedback email | `support@petxport.org` |
| Marketing URL | `https://petxport.org` |
| Privacy policy URL | `https://petxport.org/privacy` |
| Sign-in required | Yes: `app_review@petxport.org` and its password |
| Contact name, phone, email | **You** |
| Review notes | The same notes as section 7 |

**What to Test:**

```
Log in with the account your rescue invited you with.
- Open a transport: check the route map, your leg and the hand-off times.
- Offer to drive an open leg, or confirm an offer if you are a coordinator.
- Send a message in the team chat.
- Turn on notifications under My profile and check that one arrives.
- Tap a PetXport link in an email and check that it opens in the app.
```

## 9. Things a reviewer may raise

- **"It is a website in a wrapper" (guideline 4.2).** The app loads the PetXport site inside a
  native shell. What it adds over the browser: notifications, passkey sign-in, and links that
  open in the app. The review notes point to these. This is the most likely reason for a
  first rejection.
- **Chat without in-app reporting (guideline 1.2).** Apps with user-written content are
  expected to offer a way to report content and block people. PetXport's chat is limited to
  invited members of one transport and the notes say so, but there is no report or block
  button in the app. If Apple asks, that is a small feature to add.
- **Before submitting:** set the password for `app_review@petxport.org` and log in once in the
  app to confirm the Review Rescue appears.
