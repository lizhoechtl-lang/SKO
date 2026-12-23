// Firestore version of the data layer — replaces the Supabase api.js.
// Same exported function names/signatures as before, so App.jsx barely changes.

import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, getDocs,
  query, where, orderBy, onSnapshot, arrayUnion, arrayRemove, serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebaseClient";

/* ---------------- Attendee profile ---------------- */

export async function upsertAttendeeProfile({ email, name, company }) {
  const ref = doc(db, "attendees", email);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, { name, company: company || "" });
    return { ...existing.data(), name, company: company || "" };
  }
  const data = { email, name, company: company || "", title: "Delegate", isOrganizer: false, createdAt: serverTimestamp() };
  await setDoc(ref, data);
  return data;
}

export async function getAttendee(email) {
  const snap = await getDoc(doc(db, "attendees", email));
  return snap.exists() ? snap.data() : null;
}

export async function getAllAttendees() {
  const snap = await getDocs(collection(db, "attendees"));
  return snap.docs.map((d) => d.data()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function setOrganizer(email, isOrganizer) {
  await updateDoc(doc(db, "attendees", email), { isOrganizer });
}

/* ---------------- Itinerary ("My Agenda") ---------------- */

export async function getItinerary(email) {
  const snap = await getDoc(doc(db, "itineraries", email));
  return snap.exists() ? snap.data().sessionIds || [] : [];
}

export async function toggleItinerary(email, sessionId, isSaved) {
  const ref = doc(db, "itineraries", email);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { sessionIds: isSaved ? [] : [sessionId] });
    return;
  }
  await updateDoc(ref, { sessionIds: isSaved ? arrayRemove(sessionId) : arrayUnion(sessionId) });
}

/* ---------------- Connections ---------------- */

export async function getConnections(email) {
  const snap = await getDoc(doc(db, "connections", email));
  return snap.exists() ? snap.data().connectedEmails || [] : [];
}

export async function toggleConnection(email, targetEmail, isConnected) {
  const ref = doc(db, "connections", email);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { connectedEmails: isConnected ? [] : [targetEmail] });
    return;
  }
  await updateDoc(ref, { connectedEmails: isConnected ? arrayRemove(targetEmail) : arrayUnion(targetEmail) });
}

/* ---------------- Announcements ---------------- */

export async function getAnnouncements() {
  const q = query(collection(db, "announcements"), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      created_at: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
    };
  });
}

export async function postAnnouncement({ title, body, author }) {
  await addDoc(collection(db, "announcements"), { title, body, author, createdAt: serverTimestamp() });
}

export function subscribeAnnouncements(onChange) {
  const q = query(collection(db, "announcements"), orderBy("createdAt", "desc"));
  return onSnapshot(q, () => onChange());
}

/* ---------------- Live polls ---------------- */

export async function getPoll(sessionId) {
  const pollSnap = await getDoc(doc(db, "polls", sessionId));
  if (!pollSnap.exists()) return null;
  const poll = pollSnap.data();
  const votesSnap = await getDocs(collection(db, "polls", sessionId, "votes"));
  const counts = {};
  const voters = [];
  votesSnap.forEach((v) => {
    const { optionId, email } = v.data();
    counts[optionId] = (counts[optionId] || 0) + 1;
    voters.push(email);
  });
  return {
    question: poll.question,
    options: poll.options.map((o) => ({ ...o, votes: counts[o.id] || 0 })),
    voters,
  };
}

export async function castVote(sessionId, email, optionId) {
  // Doc ID = the attendee's email, so a second vote just overwrites — combined
  // with the UI's own "already voted" check, this keeps one vote per person.
  const ref = doc(db, "polls", sessionId, "votes", email);
  const existing = await getDoc(ref);
  if (existing.exists()) return;
  await setDoc(ref, { email, optionId, createdAt: serverTimestamp() });
}

export function subscribePollVotes(sessionId, onChange) {
  return onSnapshot(collection(db, "polls", sessionId, "votes"), () => onChange());
}

/* ---------------- Live Q&A ---------------- */

export async function getQuestions(sessionId) {
  const q = query(collection(db, "qaQuestions"), where("sessionId", "==", sessionId));
  const snap = await getDocs(q);
  const questions = [];
  for (const d of snap.docs) {
    const upvotesSnap = await getDocs(collection(db, "qaQuestions", d.id, "upvotes"));
    questions.push({
      id: d.id,
      ...d.data(),
      attendee_name: d.data().name,
      upvotes: upvotesSnap.docs.map((u) => u.id),
    });
  }
  return questions.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

export async function postQuestion(sessionId, email, name, questionText) {
  await addDoc(collection(db, "qaQuestions"), { sessionId, email, name, question: questionText, createdAt: serverTimestamp() });
}

export async function upvoteQuestion(questionId, email) {
  await setDoc(doc(db, "qaQuestions", questionId, "upvotes", email), { email });
}

export function subscribeQuestions(sessionId, onChange) {
  const q = query(collection(db, "qaQuestions"), where("sessionId", "==", sessionId));
  return onSnapshot(q, () => onChange());
}

/* ---------------- Allowlist (who can request a sign-in link) ---------------- */
 
export async function isEmailAllowed(email) {
  const snap = await getDoc(doc(db, "allowedAttendees", email));
  return snap.exists();
}
 
export async function getAllowedEmails() {
  const snap = await getDocs(collection(db, "allowedAttendees"));
  return snap.docs.map((d) => d.id).sort();
}
 
export async function addAllowedEmails(emails) {
  for (const email of emails) {
    await setDoc(doc(db, "allowedAttendees", email), { email, addedAt: serverTimestamp() });
  }
}
 
export async function removeAllowedEmail(email) {
  await deleteDoc(doc(db, "allowedAttendees", email));
}
 

/* Add this one function to the end of src/api.js
   (needs deleteDoc, which should already be imported from earlier —
   double check the firebase/firestore import line at the top of api.js
   includes deleteDoc; add it if not.) */
 
export async function deleteAnnouncement(id) {
  await deleteDoc(doc(db, "announcements", id));
}
 
/* ---------------------------------------------------------------------- */
/*  ADD THESE TO THE END OF src/api.js                                    */
/*  Uses collection, doc, addDoc, setDoc, query, orderBy, onSnapshot,     */
/*  and serverTimestamp — all should already be imported from earlier     */
/*  work. Double-check the firebase/firestore import line at the top      */
/*  includes all of these; add any that are missing.                     */
/* ---------------------------------------------------------------------- */

// Real-time message list for one attendee's thread with the organizers.
export function subscribeMessages(threadEmail, onChange) {
  const q = query(collection(db, "conversations", threadEmail, "messages"), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

// Sends a message into that thread and updates the thread's preview
// (last message, timestamp, and the attendee's display name once known).
export async function sendMessage(threadEmail, { senderEmail, senderName, text }) {
  await addDoc(collection(db, "conversations", threadEmail, "messages"), {
    senderEmail, senderName, text, createdAt: serverTimestamp(),
  });
  const update = {
    attendeeEmail: threadEmail,
    lastMessage: text,
    lastMessageAt: serverTimestamp(),
  };
  if (senderEmail === threadEmail) update.attendeeName = senderName;
  await setDoc(doc(db, "conversations", threadEmail), update, { merge: true });
}

// Real-time list of every attendee's conversation, for the organizer inbox.
export function subscribeConversations(onChange) {
  const q = query(collection(db, "conversations"), orderBy("lastMessageAt", "desc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      ...data,
      lastMessageAt: data.lastMessageAt?.toDate ? data.lastMessageAt.toDate().getTime() : null,
    };
  })));
}

/* ---------------------------------------------------------------------- */
/*  ADD THESE TO THE END OF src/api.js                                    */
/*  Uses collection, doc, getDoc, setDoc, addDoc, deleteDoc, getDocs,     */
/*  query, orderBy, onSnapshot — all should already be imported from      */
/*  earlier work. Double-check the firebase/firestore import line at the  */
/*  top of api.js includes all of these; add any that are missing.       */
/* ---------------------------------------------------------------------- */

/* ---------------- Sessions ---------------- */

export function subscribeSessions(onChange) {
  return onSnapshot(collection(db, "sessions"), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

export async function upsertSession(id, data) {
  await setDoc(doc(db, "sessions", id), data, { merge: true });
}

export async function deleteSession(id) {
  await deleteDoc(doc(db, "sessions", id));
}

/* ---------------- Speakers ---------------- */

export function subscribeSpeakers(onChange) {
  return onSnapshot(collection(db, "speakers"), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

export async function upsertSpeaker(id, data) {
  await setDoc(doc(db, "speakers", id), data, { merge: true });
}

export async function deleteSpeaker(id) {
  await deleteDoc(doc(db, "speakers", id));
}

/* ---------------- Days ---------------- */

export function subscribeDays(onChange) {
  const q = query(collection(db, "days"), orderBy("day", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => d.data())));
}

export async function upsertDay(dayNumber, data) {
  await setDoc(doc(db, "days", String(dayNumber)), { day: dayNumber, ...data }, { merge: true });
}

export async function deleteDay(dayNumber) {
  await deleteDoc(doc(db, "days", String(dayNumber)));
}

/* ---------------- Venue spots ---------------- */

export function subscribeVenueSpots(onChange) {
  return onSnapshot(collection(db, "venueSpots"), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

// Pass id=null to create a new spot (auto-generated ID); pass an existing
// id to update that spot in place.
export async function upsertVenueSpot(id, data) {
  if (id) {
    await setDoc(doc(db, "venueSpots", id), data, { merge: true });
  } else {
    await addDoc(collection(db, "venueSpots"), data);
  }
}

export async function deleteVenueSpot(id) {
  await deleteDoc(doc(db, "venueSpots", id));
}

/* ---------------- Event config (hotel name/address/map) ---------------- */

export function subscribeEventConfig(onChange) {
  return onSnapshot(doc(db, "eventConfig", "main"), (snap) => onChange(snap.exists() ? snap.data() : {}));
}

export async function updateEventConfig(data) {
  await setDoc(doc(db, "eventConfig", "main"), data, { merge: true });
}

/* ---------------------------------------------------------------------- */
/*  ADD THIS TO THE END OF src/api.js                                    */
/*  Powers the new "Manage Groups" screen (More → Manage Groups). It      */
/*  reuses updateDoc/doc, already imported from earlier work.             */
/* ---------------------------------------------------------------------- */

export async function setAttendeeGroups(email, groups) {
  await updateDoc(doc(db, "attendees", email), { groups });
}

/* ---------------------------------------------------------------------- */
/*  ADD THESE TO THE END OF src/api.js                                    */
/*  Uses doc, setDoc, addDoc, collection, query, where, orderBy,          */
/*  onSnapshot, arrayUnion, arrayRemove, serverTimestamp — all already    */
/*  imported at the top of api.js from earlier work.                      */
/*                                                                        */
/*  Connections model (stored in the existing connections/{email} doc):   */
/*    connectedEmails — people I have tapped Connect on                   */
/*    declinedEmails  — people whose request I declined / removed         */
/*  A MUTUAL connection = each person has the other in connectedEmails.   */
/* ---------------------------------------------------------------------- */

// Firestore map keys can't safely contain "." or "@", so emails are
// flattened for use as keys inside a chat document.
export const emailKey = (e) => String(e).replace(/[^a-zA-Z0-9]/g, "_");

// One chat per pair of people; sorting makes the ID identical for both.
export const chatIdFor = (a, b) => [a, b].sort().join("__");

/* ---------------- Connections ---------------- */

export function subscribeMyConnections(email, onChange) {
  return onSnapshot(doc(db, "connections", email), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    onChange({ connectedEmails: d.connectedEmails || [], declinedEmails: d.declinedEmails || [] });
  });
}

// Everyone who has tapped Connect on ME (returns their emails).
export function subscribeIncomingRequests(email, onChange) {
  const q = query(collection(db, "connections"), where("connectedEmails", "array-contains", email));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => d.id)));
}

// Connect with someone (also used to ACCEPT their request).
export async function connectWith(me, other) {
  await setDoc(doc(db, "connections", me), { connectedEmails: arrayUnion(other), declinedEmails: arrayRemove(other) }, { merge: true });
}

// Cancel a request I sent that hasn't been answered.
export async function withdrawConnection(me, other) {
  await setDoc(doc(db, "connections", me), { connectedEmails: arrayRemove(other) }, { merge: true });
}

// Decline an incoming request (hides it from my Requests list).
export async function declineConnection(me, other) {
  await setDoc(doc(db, "connections", me), { declinedEmails: arrayUnion(other) }, { merge: true });
}

// Remove an existing mutual connection.
export async function disconnectFrom(me, other) {
  await setDoc(doc(db, "connections", me), { connectedEmails: arrayRemove(other), declinedEmails: arrayUnion(other) }, { merge: true });
}

/* ---------------- Attendee-to-attendee chats ---------------- */

// All chats I'm part of, newest first (sorted here to avoid needing an index).
export function subscribeMyChats(email, onChange) {
  const q = query(collection(db, "chats"), where("participants", "array-contains", email));
  return onSnapshot(q, (snap) => {
    const rows = snap.docs.map((d) => {
      const x = d.data();
      const readAtMap = {};
      Object.entries(x.readAt || {}).forEach(([k, v]) => { readAtMap[k] = v && v.toMillis ? v.toMillis() : Date.now(); });
      return {
        id: d.id,
        ...x,
        lastMessageAt: x.lastMessageAt && x.lastMessageAt.toMillis ? x.lastMessageAt.toMillis() : Date.now(),
        readAtMap,
      };
    });
    rows.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    onChange(rows);
  });
}

export function subscribeChatMessages(chatId, onChange) {
  const q = query(collection(db, "chats", chatId, "messages"), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

export async function sendChatMessage(me, other, { senderName, otherName, text }) {
  const chatId = chatIdFor(me, other);
  // The chat document is written first — the security rules check it
  // (participants + mutual connection) before allowing the message.
  await setDoc(doc(db, "chats", chatId), {
    participants: [me, other].sort(),
    names: { [emailKey(me)]: senderName || me, [emailKey(other)]: otherName || other },
    lastMessage: text,
    lastMessageAt: serverTimestamp(),
    lastSenderEmail: me,
    readAt: { [emailKey(me)]: serverTimestamp() },
  }, { merge: true });
  await addDoc(collection(db, "chats", chatId, "messages"), {
    senderEmail: me, senderName: senderName || me, text, createdAt: serverTimestamp(),
  });
}

// Records that I've read this chat up to now (clears the unread badge).
export async function markChatRead(me, other) {
  await setDoc(doc(db, "chats", chatIdFor(me, other)), { readAt: { [emailKey(me)]: serverTimestamp() } }, { merge: true });
}
/* ---------------------------------------------------------------------- */
/*  ADD THESE TO THE END OF src/api.js                                    */
/*  Also add `deleteDoc` to the firebase/firestore import line at the top */
/*  (the others — collection, doc, addDoc, setDoc, updateDoc, getDocs,    */
/*  query, where, onSnapshot, serverTimestamp — are already there).       */
/* ---------------------------------------------------------------------- */

const pollFromDoc = (d) => {
  const data = d.data();
  return { id: d.id, ...data, createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : 0 };
};

// Polls that are open right now (any session) — drives the Home card + toast.
export function subscribeOpenPolls(onChange) {
  const q = query(collection(db, "livePolls"), where("status", "==", "open"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map(pollFromDoc)));
}

// Every poll for one session (attendee Live screen).
export function subscribePollsForSession(sessionId, onChange) {
  const q = query(collection(db, "livePolls"), where("sessionId", "==", sessionId));
  return onSnapshot(q, (snap) => onChange(snap.docs.map(pollFromDoc)));
}

// Every poll (organizer Poll Builder).
export function subscribeAllPolls(onChange) {
  return onSnapshot(collection(db, "livePolls"), (snap) => onChange(snap.docs.map(pollFromDoc)));
}

// Create (no id) or edit (id) a poll definition.
export async function savePoll(poll, organizerEmail) {
  const { id, ...rest } = poll;
  if (id) { await updateDoc(doc(db, "livePolls", id), rest); return id; }
  const ref = await addDoc(collection(db, "livePolls"), {
    ...rest, status: "draft", createdBy: organizerEmail, createdAt: serverTimestamp(),
  });
  return ref.id;
}

// Open / close / reopen. `results` (optional) is the summary to publish.
export async function setPollStatus(pollId, status, results) {
  const patch = { status };
  if (results !== undefined) patch.results = results;
  await updateDoc(doc(db, "livePolls", pollId), patch);
}

// Organizer's device publishes the aggregated results onto the poll doc.
export async function publishPollResults(pollId, results) {
  await updateDoc(doc(db, "livePolls", pollId), { results });
}

// Deletes a poll and all its responses.
export async function deletePoll(pollId) {
  const snap = await getDocs(collection(db, "livePolls", pollId, "responses"));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, "livePolls", pollId));
}

// Organizer: raw responses, for aggregation.
export function subscribePollResponses(pollId, onChange) {
  return onSnapshot(collection(db, "livePolls", pollId, "responses"), (snap) => onChange(snap.docs.map((d) => d.data())));
}

// Attendee: my own response to a poll (null if I haven't answered).
export function subscribeMyPollResponse(pollId, email, onChange) {
  return onSnapshot(doc(db, "livePolls", pollId, "responses", email), (snap) => onChange(snap.exists() ? snap.data() : null));
}

// Attendee: one answer per person (doc id = email; rules block a second write).
export async function submitPollResponse(pollId, email, payload) {
  await setDoc(doc(db, "livePolls", pollId, "responses", email), { email, ...payload, createdAt: serverTimestamp() });
}
/* ADD TO THE END OF src/api.js (deleteDoc, getDocs, collection, doc are already imported). */

// Organizer: delete a Q&A question and its upvotes.
export async function deleteQuestion(questionId) {
  const ups = await getDocs(collection(db, "qaQuestions", questionId, "upvotes"));
  await Promise.all(ups.docs.map((u) => deleteDoc(u.ref)));
  await deleteDoc(doc(db, "qaQuestions", questionId));
}
// APPEND to your src/api.js (deleteDoc is already imported from the polls update; if not, add it to the
// firebase/firestore import list at the top of api.js).

// Organizer: remove attendees from the event. Deletes their profile and allow-list entry, so they vanish
// from the directory and the app no longer lets them in (they see "not registered").
export async function removeAttendees(emails) {
  await Promise.all(emails.flatMap((e) => [
    deleteDoc(doc(db, "attendees", e)),
    deleteDoc(doc(db, "allowedAttendees", e)),
  ]));
}
/* ADD TO THE END OF src/api.js (updateDoc, doc, arrayUnion, arrayRemove are already imported). */

// Organizer: edit an attendee's profile fields and/or groups.
export async function updateAttendee(email, patch) {
  await updateDoc(doc(db, "attendees", email), patch);
}

// Organizer: add one group to many attendees at once.
export async function addGroupToAttendees(emails, group) {
  await Promise.all(emails.map((e) => updateDoc(doc(db, "attendees", e), { groups: arrayUnion(group) })));
}

// Organizer: remove one group from many attendees at once.
export async function removeGroupFromAttendees(emails, group) {
  await Promise.all(emails.map((e) => updateDoc(doc(db, "attendees", e), { groups: arrayRemove(group) })));
}
// APPEND to the end of src/api.js (collection and onSnapshot are already imported there).

// Organizer console: live feed of ALL Q&A questions (used for the per-session question counts).
export function subscribeAllQuestions(onChange) {
  return onSnapshot(collection(db, "qaQuestions"), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}