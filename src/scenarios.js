// Pre-written conversations that give each test message some context.
// "from: 'me'" = blue bubble on the right; anything else is the other person.
// For group chats, add a "sender" name so it appears above their bubble.

const SCENARIOS = [
  {
    id: "late-friend",
    title: "Friend flaked on plans",
    contact: "Casey",
    messages: [
      { time: "Today 6:41 PM" },
      { from: "me", text: "Are you coming? We've been waiting for 15 minutes" },
      { from: "them", text: "Sorry I totally forgot but I'll see you next week!" },
    ],
  },
  {
    id: "group-project",
    title: "Group project deadline",
    contact: "CSE Project Group",
    group: true,
    messages: [
      { time: "Today 11:02 PM" },
      { from: "me", text: "Reminder the slides are due at 9am tomorrow" },
      { from: "them", sender: "Jordan", text: "hey so I didn't get to my part, can someone cover it?" },
      { from: "them", sender: "Sam", text: "lol same, been super busy" },
    ],
  },
  {
    id: "roommate",
    title: "Roommate and the dishes",
    contact: "Morgan",
    messages: [
      { time: "Yesterday 9:15 PM" },
      { from: "me", text: "Can you do your dishes tonight?" },
      { from: "them", text: "yeah for sure" },
      { time: "Today 8:30 AM" },
      { from: "them", text: "sorry didn't get to them, will do later" },
    ],
  },
  {
    id: "debate",
    title: "Debating an article",
    contact: "Riley",
    messages: [
      { time: "Today 2:10 PM" },
      { from: "them", text: "did you see that article saying social media is making everyone more anxious?" },
      { from: "them", text: "idk I feel like that's overblown" },
    ],
  },
];

// Lets Node scripts (e.g. the evaluation) reuse this file later.
if (typeof module !== "undefined") module.exports = { SCENARIOS };
