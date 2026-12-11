import { BRUNO, BRUNO_PHOTO, LEGS, PLACES } from './Demo';
import { AppScreen, Btn, Card, Face, Field, Heading, Mail, MiniMap, Notice, Pane, Panes, Show, Tag, Walkthrough, ease, type Scene } from './Walkthrough';

/**
 * The two longer demos on the Demo page: a coordinator's first week, and a driver's first
 * transport. The people and the dog are the same as in the short demo on the home page, and
 * like it these are illustrations: the transport never ran.
 */

const DAVID = { name: 'David', photo: '/demo/david.webp' };
const JANE = { name: 'Jane', photo: '/demo/jane.webp' };
const JOHN = { name: 'John', photo: '/demo/john.webp' };
const JILL = { name: 'Jill', photo: '/demo/jill.webp' };

const town = (i: number) => PLACES[i]!.name.split(',')[0]!;
const LEG_TIMES = ['8:00 am to 9:35 am', '9:50 am to 11:25 am', '11:40 am to 1:15 pm', '1:30 pm to 3:10 pm'];
const COORD_TABS = ['Home', 'Drivers', 'Animals', 'Settings'];
const DRIVER_TABS = ['Home', 'My profile'];

/** One row of the legs list. */
function LegRow({ i, tag, highlight = false }: { i: number; tag: React.ReactNode; highlight?: boolean }) {
  return (
    <li className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ring-1 ${ease} ${highlight ? 'bg-brand-50 ring-brand-200' : 'bg-white ring-slate-200'}`}>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-slate-800">
          Leg {i + 1} · {town(i)} → {town(i + 1)}
        </p>
        <p className="text-[11px] text-slate-500">about 100 mi · {LEG_TIMES[i]}</p>
      </div>
      {tag}
    </li>
  );
}

const BrunoCard = ({ children }: { children?: React.ReactNode }) => (
  <div className="flex items-center gap-3">
    <img src={BRUNO} alt="Bruno, a Rottweiler" className="h-14 w-14 shrink-0 rounded-xl bg-slate-200 object-cover ring-1 ring-slate-200" />
    <div className="min-w-0">
      <p className="text-sm font-semibold text-slate-900">Bruno</p>
      <p className="text-xs text-slate-500">Dog · Rottweiler · Large (50–90 lb)</p>
      {children}
    </div>
  </div>
);

// ---------------------------------------------------------------------------------------------

const coordinator: Scene[] = [
  {
    title: 'Set up your rescue',
    text: 'Rescues join by invitation. Open the link in your email, choose a password, then make the place yours: logo, time zone and how long a leg should be.',
    beats: 5,
    view: (b) => (
      <div className="p-3 sm:p-4">
        <Panes>
          <Pane on={b < 2}>
            <Mail from="PetXport" subject="Demo Rescue is ready for you">
              <p>Hi David,</p>
              <p>Your rescue’s private area on PetXport has been set up, and you are its administrator. Use this link to choose a password and get started.</p>
              <Btn pressed={b === 1}>Set up my account</Btn>
            </Mail>
          </Pane>
          <Pane on={b === 2} className="mx-auto w-full max-w-md">
            <Card className="space-y-2">
              <Heading>Welcome, David</Heading>
              <Field label="Email" value="david@demo-rescue.example" />
              <Field label="Choose a password" value="••••••••••••" on={b >= 2} />
              <Field label="Mobile phone" value="(704) 555-0142" on={b >= 2} />
              <Btn>Join Demo Rescue</Btn>
            </Card>
          </Pane>
          <Pane on={b >= 3}>
            <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
              <AppScreen tabs={COORD_TABS} tab="Settings" who={DAVID}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="space-y-2">
                    <Heading>Your rescue</Heading>
                    <div className="flex items-center gap-3">
                      <img src="/icon.svg" alt="" className="h-12 w-12 rounded-xl ring-1 ring-slate-200" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900">Demo Rescue</p>
                        <p className="text-[11px] text-slate-500">petxport.org/o/demo-rescue</p>
                      </div>
                    </div>
                    <Field label="Time zone" value="Eastern Time (New York)" />
                  </Card>
                  <Card className="space-y-2">
                    <Heading>How you plan</Heading>
                    <Field label="A leg is about" value="100 miles or 2 hours" on={b >= 3} />
                    <Field label="Allow for each hand-off" value="15 minutes" on={b >= 3} />
                    <div className="flex items-center gap-2">
                      <Btn pressed={b === 3}>Save</Btn>
                      <Show on={b >= 4}>
                        <Tag tone="green">✓ Saved</Tag>
                      </Show>
                    </div>
                  </Card>
                </div>
              </AppScreen>
            </div>
          </Pane>
        </Panes>
      </div>
    ),
  },
  {
    title: 'Add a dog',
    text: 'Put Bruno on your list of animals as soon as you know he needs a ride, with his picture and anything a driver should know. He waits there until a transport is planned.',
    beats: 5,
    view: (b) => (
      <AppScreen tabs={COORD_TABS} tab="Animals" who={DAVID}>
        <div className="mb-3 flex items-center justify-between">
          <Heading>Animals</Heading>
          <Btn pressed={b === 0}>Add an animal</Btn>
        </div>
        <Panes>
          <Pane on={b >= 1 && b < 4} className="mx-auto w-full max-w-lg">
            <Card className="space-y-2">
              <Heading>Add an animal</Heading>
              <div className="flex gap-3">
                <div className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-[11px] text-slate-400 ring-1 ring-slate-200`}>
                  <img src={BRUNO} alt="" className={`h-full w-full object-cover ${ease} ${b >= 3 ? 'opacity-100' : 'opacity-0'}`} />
                </div>
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <Field label="Name" value="Bruno" on={b >= 1} />
                  <Field label="Kind" value="Dog" on={b >= 1} />
                  <Field label="Breed" value="Rottweiler" on={b >= 2} />
                  <Field label="Size" value="Large (50–90 lb)" on={b >= 2} />
                </div>
              </div>
              <Field label="Notes for drivers" value="Gentle giant. Loves his pink toy; bring it along." on={b >= 3} />
              <Btn pressed={b === 3}>Add Bruno</Btn>
            </Card>
          </Pane>
          <Pane on={b >= 4} className="mx-auto w-full max-w-lg">
            <Card>
              <div className="flex items-start justify-between gap-2">
                <BrunoCard>
                  <p className="mt-1 text-xs text-slate-700">Gentle giant. Loves his pink toy; bring it along.</p>
                </BrunoCard>
                <Tag tone="amber">Waiting</Tag>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Listed today · no transport yet</p>
              <Btn className="mt-2">Plan a transport</Btn>
            </Card>
          </Pane>
        </Panes>
      </AppScreen>
    ),
  },
  {
    title: 'Invite your drivers',
    text: 'Paste your volunteers’ email addresses. Each one gets a link to set up their own account and fill in their own details, so you are not typing them all in.',
    beats: 5,
    view: (b) => (
      <AppScreen tabs={COORD_TABS} tab="Drivers" who={DAVID}>
        <div className="mb-3 flex items-center justify-between">
          <Heading>Drivers</Heading>
          <Btn pressed={b === 0}>Invite drivers</Btn>
        </div>
        <Panes>
          <Pane on={b >= 1 && b < 3} className="mx-auto w-full max-w-lg">
            <Card className="space-y-2">
              <Heading>Invite drivers</Heading>
              <Field label="Email addresses, one per line or separated by commas" value={<span className="block whitespace-pre leading-5">{'jane@example.org\njohn@example.org'}</span>} on={b >= 1} />
              <div className="flex items-center gap-2">
                <Btn pressed={b === 2}>Send invitations</Btn>
                <Show on={b >= 2}>
                  <Tag tone="green">✓ 2 invitations sent</Tag>
                </Show>
              </div>
            </Card>
          </Pane>
          <Pane on={b >= 3}>
            <ul className="mx-auto max-w-lg space-y-2">
              {[
                { p: JANE, email: 'jane@example.org', home: 'Greensboro, NC · up to 60 mi · Blue Subaru Outback' },
                { p: JOHN, email: 'john@example.org', home: 'South Hill, VA · up to 80 mi · Gray Honda CR-V' },
              ].map(({ p, email, home }, i) => {
                const joined = b >= 4;
                return (
                  <li key={email}>
                    <Card className="flex items-center gap-3">
                      <div className="relative h-9 w-9 shrink-0">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-500">{email[0]!.toUpperCase()}</div>
                        <img src={p.photo} alt="" style={{ transitionDelay: `${i * 400}ms` }} className={`absolute inset-0 h-9 w-9 rounded-full object-cover ${ease} ${joined ? 'opacity-100' : 'opacity-0'}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">{joined ? p.name : email}</p>
                        <p className="truncate text-[11px] text-slate-500">{joined ? home : 'Invitation sent · has not joined yet'}</p>
                      </div>
                      <Tag tone={joined ? 'green' : 'slate'}>{joined ? 'Joined' : 'Invited'}</Tag>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </Pane>
        </Panes>
      </AppScreen>
    ),
  },
  {
    title: 'Create a transport',
    text: 'Say where Bruno is picked up, where he is going and when he leaves. PetXport finds the route and splits it into legs of about 100 miles, each ending where two drivers can meet.',
    beats: 5,
    view: (b) => (
      <AppScreen tabs={COORD_TABS} tab="Home" who={DAVID}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Panes>
            <Pane on={b < 3}>
              <Card className="space-y-2">
                <Heading>New transport</Heading>
                <div>
                  <p className="text-[11px] text-slate-500">Who is travelling</p>
                  <p className="flex items-center gap-2 rounded-md bg-white px-2 py-1 text-xs text-slate-800 ring-1 ring-inset ring-slate-300">
                    <span className="text-brand-700">☑</span>
                    <img src={BRUNO} alt="" className="h-5 w-5 rounded bg-slate-200 object-cover" />
                    Bruno · Rottweiler · large
                  </p>
                </div>
                <Field label="Pickup place" value={PLACES[0].name} on={b >= 1} />
                <Field label="Destination" value={PLACES[4].name} on={b >= 1} />
                <Field label="Leaves the pickup place at" value="Saturday, 8:00 am" on={b >= 2} />
                <Btn pressed={b === 2}>{b >= 2 ? 'Finding the route…' : 'Plan the route'}</Btn>
              </Card>
            </Pane>
            <Pane on={b >= 3}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">Bruno to his new home</p>
                  <p className="truncate text-[11px] text-slate-500">Charlotte, NC → Washington, DC · Saturday</p>
                </div>
                <Tag>Draft</Tag>
              </div>
              <ul className="space-y-1.5">
                {LEGS.map((_, i) => (
                  <Show key={i} on={b >= 4}>
                    <LegRow i={i} tag={<Tag tone="amber">Open</Tag>} />
                  </Show>
                ))}
              </ul>
              <Show on={b >= 4} className="mt-2">
                <Btn>Request volunteers</Btn>
              </Show>
            </Pane>
          </Panes>
          <MiniMap id="demo-c4" route={b >= 3} legs={b >= 4} />
        </div>
      </AppScreen>
    ),
  },
  {
    title: 'Share it on Facebook',
    text: 'Still short of drivers? Switch on the transport’s public page. PetXport writes the post for you, every leg included: paste it into Facebook with the link. Anyone who offers comes to you first.',
    beats: 8,
    view: (b) => (
      <AppScreen tabs={COORD_TABS} tab="Home" who={DAVID}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Card className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Heading>Public “drivers needed” page</Heading>
                <Tag tone={b >= 1 ? 'green' : 'slate'}>{b >= 1 ? 'On' : 'Off'}</Tag>
              </div>
              <Panes>
                <Pane on={b < 1}>
                  <p className="mb-2 text-[11px] leading-relaxed text-slate-600">A page anyone can open. It shows the animals’ names and pictures, the towns, the date and which legs need a driver.</p>
                  <Btn pressed={b === 0}>Create public page</Btn>
                </Pane>
                <Pane on={b >= 1} className="space-y-2">
                  <Field label="Public link" value="petxport.org/s/demo-rescue/k3Tq…" />
                  <div className="flex flex-wrap gap-1.5">
                    <Btn quiet>Copy link</Btn>
                    <Btn pressed={b === 2}>Share on Facebook</Btn>
                  </div>
                  {/* The step that says the words are copied and need pasting */}
                  <Show on={b >= 2 && b < 6}>
                    <div className="space-y-1.5 rounded-lg bg-brand-50 p-2 ring-1 ring-brand-200">
                      <p className="text-xs font-semibold text-slate-900">Post it on Facebook</p>
                      <p className="text-[11px] leading-relaxed text-slate-700">
                        <span className="font-semibold text-emerald-800">✓ The words for your post have been copied.</span> Open Facebook, click in “What’s on your mind?” and paste.
                      </p>
                      <Btn pressed={b === 3}>Open Facebook</Btn>
                    </div>
                  </Show>
                </Pane>
              </Panes>
            </Card>
            <Show on={b >= 6}>
              <Card>
                <div className="flex items-center justify-between gap-2">
                  <Heading>People who offered to help</Heading>
                  <Tag tone={b >= 7 ? 'green' : 'amber'}>{b >= 7 ? 'Invited' : '1 new offer'}</Tag>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Face src={JILL.photo} className="h-8 w-8" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900">Jill</p>
                    <p className="truncate text-[11px] text-slate-500">Offered for leg 4 · “I’m in Richmond most Saturdays.”</p>
                  </div>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <Btn pressed={b === 7}>Invite to the team</Btn>
                  <Btn quiet>Not this time</Btn>
                </div>
              </Card>
            </Show>
          </div>
          {/* The post, as it looks in a social feed */}
          <Show on={b >= 4}>
            <div className="overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-slate-200">
              <div className="flex items-center gap-2 px-3 py-2">
                <Face src={DAVID.photo} className="h-8 w-8" />
                <div>
                  <p className="text-xs font-semibold text-slate-900">David</p>
                  <p className="text-[11px] text-slate-500">{b >= 6 ? 'Just now · Rescue Transport Volunteers' : 'Create post'}</p>
                </div>
              </div>
              {/* An empty post, then the pasted words */}
              <div className="grid px-3 pb-2">
                <p aria-hidden={b >= 5} className={`text-sm text-slate-400 [grid-area:1/1] ${ease} ${b >= 5 ? 'opacity-0' : 'opacity-100'}`}>What’s on your mind, David?</p>
                <div aria-hidden={b < 5} className={`space-y-0.5 text-[11px] leading-relaxed text-slate-700 [grid-area:1/1] ${ease} ${b >= 5 ? 'opacity-100' : 'opacity-0'}`}>
                <p className="text-xs text-slate-800">Bruno needs a ride: Charlotte, NC to Washington, DC, Saturday. Demo Rescue is looking for a volunteer driver for 1 leg.</p>
                {LEGS.map((_, i) => (
                  <p key={i}>
                    <span className={i === 3 ? 'font-semibold text-slate-900' : ''}>Leg {i + 1}: {town(i)} → {town(i + 1)}</span> · {LEG_TIMES[i]}
                    {i === 3 ? ' · DRIVER NEEDED' : ' · covered'}
                  </p>
                ))}
                <p>Can you help? Offer here: petxport.org/s/demo-rescue/k3Tq…</p>
                </div>
              </div>
              <div className="flex border-t border-slate-200 bg-slate-100">
                <img src={BRUNO} alt="Bruno" className="h-20 w-20 shrink-0 object-cover" />
                <div className="min-w-0 px-2.5 py-1.5">
                  <p className="text-[10px] uppercase tracking-wide text-slate-500">petxport.org</p>
                  <p className="text-xs font-semibold leading-snug text-slate-900">Bruno needs a ride: Charlotte, NC to Washington, DC</p>
                  <p className="line-clamp-2 text-[11px] text-slate-600">Demo Rescue needs a volunteer driver for 1 leg on Saturday. Each leg is a couple of hours. Can you help?</p>
                </div>
              </div>
            </div>
          </Show>
        </div>
      </AppScreen>
    ),
  },
];

// ---------------------------------------------------------------------------------------------

const driver: Scene[] = [
  {
    title: 'Create your profile',
    text: 'Open the invitation from your rescue and fill in your own details: where you start from, how far you will go, and the car to look for. A picture helps the driver you are meeting spot you.',
    beats: 5,
    view: (b) => (
      <div className="p-3 sm:p-4">
        <Panes>
          <Pane on={b < 2}>
            <Mail from="Demo Rescue, via PetXport" subject="David invited you to Demo Rescue on PetXport">
              <p>Hi Jane,</p>
              <p>David added you to Demo Rescue’s volunteer transport team, where transports are planned and drivers sign up for legs.</p>
              <Btn pressed={b === 1}>Join the team</Btn>
            </Mail>
          </Pane>
          <Pane on={b >= 2}>
            <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
              <AppScreen tabs={DRIVER_TABS} tab="My profile" who={JANE}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="space-y-2">
                    <div className="flex items-center gap-3">
                      <Face src={JANE.photo} className="h-14 w-14" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Jane</p>
                        <p className="text-[11px] text-slate-500">Shown to the people you meet at a hand-off</p>
                      </div>
                    </div>
                    <Field label="Mobile phone" value="(336) 555-0117" on={b >= 2} />
                    <Field label="Home town or address" value="Greensboro, NC" on={b >= 3} />
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Will travel up to" value="60 miles" on={b >= 3} />
                      <Field label="Largest animal" value="Large" on={b >= 3} />
                    </div>
                  </Card>
                  <Card className="space-y-2">
                    <Heading>Your vehicle</Heading>
                    <div className="grid grid-cols-3 gap-2">
                      <Field label="Make" value="Subaru" on={b >= 4} />
                      <Field label="Model" value="Outback" on={b >= 4} />
                      <Field label="Color" value="Blue" on={b >= 4} />
                    </div>
                    <Field label="License plate" value={<span className="text-slate-400">Optional</span>} />
                    <p className="text-[11px] text-slate-600">
                      <span className="text-brand-700">☑</span> Email &nbsp; <span className="text-brand-700">☑</span> Push notifications
                    </p>
                    <div className="flex items-center gap-2">
                      <Btn pressed={b === 4}>Save my details</Btn>
                      <Show on={b >= 4}>
                        <Tag tone="green">✓ Saved</Tag>
                      </Show>
                    </div>
                  </Card>
                </div>
              </AppScreen>
            </div>
          </Pane>
        </Panes>
      </div>
    ),
  },
  {
    title: 'Volunteer for a leg',
    text: 'When a transport needs drivers near you, you get a notice. Open it, see the legs, and offer for the one that suits you with one tap. The coordinator confirms who drives.',
    beats: 5,
    view: (b) => (
      <AppScreen tabs={DRIVER_TABS} tab="Home" who={JANE}>
        <Panes>
          <Pane on={b < 1} className="mx-auto w-full max-w-sm pt-8">
            <Notice title="Drivers needed: Bruno to his new home">Saturday · Charlotte, NC → Washington, DC · a leg starts near you</Notice>
          </Pane>
          <Pane on={b >= 1}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <img src={BRUNO} alt="" className="h-9 w-9 rounded-lg object-cover ring-1 ring-slate-200" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">Bruno to his new home</p>
                    <p className="truncate text-[11px] text-slate-500">Saturday · 4 legs</p>
                  </div>
                </div>
                <ul className="space-y-1.5">
                  <LegRow i={0} tag={<Tag tone="brand">David</Tag>} />
                  <LegRow
                    i={1}
                    highlight
                    tag={b >= 4 ? <Tag tone="green">You are driving</Tag> : b >= 3 ? <Tag tone="brand">You offered</Tag> : <Tag tone="amber">Needs a driver</Tag>}
                  />
                </ul>
                <Card className="mt-2 space-y-2">
                  <Panes>
                    <Pane on={b < 3} className="space-y-2">
                      <p className="text-[11px] text-slate-600">Leg 2 starts in Greensboro, in range of your home.</p>
                      <Field label="Anything the coordinator should know? (optional)" value="I have a large crate." on={b >= 2} />
                      <Btn pressed={b === 2}>{b >= 2 ? 'Send my offer' : 'I can drive this'}</Btn>
                    </Pane>
                    <Pane on={b === 3}>
                      <p className="text-xs text-slate-700">You offered for leg 2. Waiting for the coordinator to confirm.</p>
                    </Pane>
                    <Pane on={b >= 4}>
                      <Notice title="You are confirmed for leg 2">David confirmed you. Your itinerary is ready.</Notice>
                    </Pane>
                  </Panes>
                </Card>
              </div>
              <MiniMap id="demo-d2" mine={1} />
            </div>
          </Pane>
        </Panes>
      </AppScreen>
    ),
  },
  {
    title: 'Your leg, always up to date',
    text: 'Your leg shows who you receive from and hand off to, and tells you if anything changes. On the day, say when you have Bruno, share where you are, and add a photo at the hand-off.',
    beats: 6,
    view: (b) => {
      const started = b >= 2;
      const done = b >= 4;
      return (
        <AppScreen tabs={DRIVER_TABS} tab="Home" who={JANE}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Card className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Heading>Leg 2 · Greensboro → South Hill</Heading>
                  <Tag tone={done ? 'green' : started ? 'amber' : 'brand'}>{done ? '✓ Done' : started ? 'On the road' : 'You are driving'}</Tag>
                </div>
                <p className="text-xs text-slate-700">
                  Saturday · leaves{' '}
                  <span className={`font-semibold ${ease} ${b >= 1 ? 'text-amber-700' : 'text-slate-900'}`}>{b >= 1 ? '10:20 am' : '9:50 am'}</span>
                  {b >= 1 && <span className="ml-1 text-[11px] text-slate-400 line-through">9:50 am</span>}
                </p>
                <div className="space-y-1.5 rounded-lg bg-slate-50 p-2 text-xs text-slate-700 ring-1 ring-slate-200">
                  <p className="flex items-center gap-1.5">
                    <Face src={DAVID.photo} />
                    <span className="text-slate-500">You receive from:</span> David · (704) 555-0142
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Face src={JOHN.photo} />
                    <span className="text-slate-500">You hand off to:</span> John · look for a gray Honda CR-V
                  </p>
                  <p>
                    <span className="text-slate-500">You are bringing:</span> Blue Subaru Outback
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {!started && <Btn quiet>Directions</Btn>}
                  {!done && <Btn pressed={b === 2 || b === 4}>{started ? 'Handed off to John' : 'I have the animals, starting now'}</Btn>}
                  {started && !done && <Btn quiet pressed={b === 3}>Add a handoff photo</Btn>}
                </div>
                <Show on={b >= 3} className="flex items-center gap-2">
                  <img src={BRUNO_PHOTO} alt="" className="h-10 w-14 rounded-lg bg-slate-200 object-cover" />
                  <p className="text-[11px] text-slate-600">Hand-off photo added · the coordinator has been told</p>
                </Show>
              </Card>
              <Panes>
                <Pane on={b === 1}>
                  <Notice title="Start time changed">Leg 2 now leaves at 10:20 am, 30 minutes later.</Notice>
                </Pane>
                <Pane on={started && !done}>
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">Sharing your location with the team until the hand-off</p>
                </Pane>
                <Pane on={b >= 5}>
                  <Card className="flex items-center gap-2">
                    <Face src={JANE.photo} className="h-8 w-8" />
                    <p className="text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">My driving history:</span> 1 leg · 98 miles · thank you!
                    </p>
                  </Card>
                </Pane>
              </Panes>
            </div>
            <MiniMap id="demo-d3" mine={1} done={done ? 2 : started ? 1 : 0} pet={done ? 2 : started ? 1 : undefined} />
          </div>
        </AppScreen>
      );
    },
  },
];

export const CoordinatorDemo = () => <Walkthrough label="Animated example of a coordinator setting up and planning a transport" scenes={coordinator} />;
export const DriverDemo = () => <Walkthrough label="Animated example of a driver joining and driving a leg" scenes={driver} />;
