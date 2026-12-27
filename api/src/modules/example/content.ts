import type { Plan } from '@driftline/shared';

// What stands in an example workspace. It is the story of the login page: the payment keys
// are late, and everything after them moves.

// The accounts are made by the migration 0028_example_team.sql, with their avatars.
export const people = {
  ananya: {
    id: 'example-ananya',
    name: 'Ananya Iyer',
    email: 'ananya@example.invalid',
    job: 'Developer',
  },
  rohan: { id: 'example-rohan', name: 'Rohan Mehta', email: 'rohan@example.invalid', job: 'Designer' },
  kavya: { id: 'example-kavya', name: 'Kavya Reddy', email: 'kavya@example.invalid', job: 'Marketing' },
};

type Task = Plan['tasks'][number];
const task = (
  key: string,
  title: string,
  assigneeId: string | null,
  days: number,
  waitsFor: string[] = [],
): Task => ({ key, title, assigneeId, days, waitsFor, fixedOn: null });

export const shopTasks = (myId: string) => [
  task('design', 'Sign off the design', people.rohan.id, 3),
  task('photos', 'Take the product photos', people.rohan.id, 4),
  task('payments', 'Connect payments', people.ananya.id, 5, ['design']),
  task('texts', 'Write the product texts', myId, 5, ['photos']),
  task('checkout', 'Test the checkout', people.ananya.id, 3, ['payments']),
  task('launch', 'Open the shop', myId, 1, ['checkout', 'texts']),
  task('newsletter', 'Send the newsletter', people.kavya.id, 1, ['launch']),
];

export const marketTasks = (myId: string) => [
  task('stall', 'Book the stall', myId, 2),
  task('signs', 'Print the signs', people.rohan.id, 4, ['stall']),
  task('team', 'Decide who works on which day', null, 2, ['stall']),
];

export const delayMessage =
  'The payment keys are late. I need 3 more days to connect everything.';

export const about = {
  kind: 'doc' as const,
  title: 'About this example',
  body: `This workspace is made up, so you can try everything. Only you can see it.

# Try this first

1. Open the **chat** of Online shop. Ananya writes that the payment keys are late.
2. The card below her message shows what else would move. Approve it.
3. Open **Health**. It shows what is late now, by how much, and why.
4. Open the **audit log**. It says where the change came from.

Ananya, Rohan and Kavya are not real, so they do not answer. The two suggestions here were written
by hand. To let the real AI read new messages, turn it on in the workspace settings.

When you are done, delete this workspace in its settings.`,
};

export const kickoff = {
  kind: 'meeting' as const,
  title: 'Kickoff of the online shop',
  body: `Kavya: People leave when shipping costs too much.
Rohan: Then we decided it: shipping is free above ₹999.
Ananya: And we open without customer accounts. We can add them later.
Kavya: Agreed. Maybe we do a video too, but let us see.`,
};

export const kickoffFound = {
  decisions: [
    {
      text: 'Shipping is free above ₹999.',
      quote: 'Then we decided it: shipping is free above ₹999.',
    },
    {
      text: 'The shop opens without customer accounts.',
      quote: 'And we open without customer accounts.',
    },
  ],
  tasks: [],
};
