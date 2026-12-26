import { liveMessageSchema, type Change, type PersonHere } from '@driftline/shared';

// Keeps one live connection to a workspace open, and opens a new one when it drops.
// It knows nothing about React or about what the changes mean.

const SAY_HERE_EVERY = 20_000;
// The server answers every "here", so this long without a word means it is gone.
const SILENT_TOO_LONG = 45_000;
// A tab that nobody looks at closes its connection. It catches up when it is back.
const HIDDEN_TOO_LONG = 60_000;
const LONGEST_WAIT = 30_000;

type Listener = {
  onChanges: (changes: Change[]) => void;
  /** Too much was missed to list. Everything has to be loaded again. */
  onStartOver: () => void;
  onPeople: (people: PersonHere[]) => void;
  onConnected: () => void;
  /** It dropped, or could not be opened. We are trying again. */
  onDropped: () => void;
};

/** `after` is the number of the last change that is already on the screen. */
export function openLiveConnection(workspaceId: string, after: number, listener: Listener) {
  let lastSeen = after;
  let projectId: string | null = null;
  let socket: WebSocket | null = null;
  let heardAt = 0;
  let failures = 0;
  let retryTimer: number | undefined;
  let hiddenTimer: number | undefined;

  function connect() {
    clearTimeout(retryTimer);
    if (socket) return;
    const url = new URL(`/api/workspaces/${workspaceId}/live?after=${lastSeen}`, location.href);
    url.protocol = url.protocol.replace('http', 'ws'); // https becomes wss
    socket = new WebSocket(url);
    heardAt = Date.now();
    socket.onopen = sayHere;
    socket.onmessage = (event) => {
      heardAt = Date.now();
      failures = 0;
      listener.onConnected();
      receive(JSON.parse(event.data as string));
    };
    socket.onclose = retry;
  }

  function receive(data: unknown) {
    const message = liveMessageSchema.parse(data);
    if (message.type === 'people') listener.onPeople(message.people);
    if (message.type === 'start-over') {
      lastSeen = message.seq;
      listener.onStartOver();
    }
    if (message.type === 'changes') {
      // While connecting, the same change can arrive twice.
      const news = message.changes.filter((change) => change.seq > lastSeen);
      if (news.length === 0) return;
      lastSeen = news.at(-1)!.seq;
      listener.onChanges(news);
    }
  }

  function disconnect() {
    if (!socket) return;
    // A dead connection can take minutes to say that it is closed. Do not wait for it.
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    socket = null;
  }

  function retry() {
    disconnect();
    listener.onDropped();
    // At once the first time, because the server closes every connection after a few
    // minutes. Then after 1, 2, 4 seconds and so on. The random part spreads people
    // out, so they do not all come back in the same moment.
    const wait = failures === 0 ? 300 : Math.min(1000 * 2 ** (failures - 1), LONGEST_WAIT);
    failures += 1;
    clearTimeout(retryTimer);
    retryTimer = window.setTimeout(connect, wait * (0.5 + Math.random() / 2));
  }

  function sayHere() {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ projectId }));
  }

  const beat = window.setInterval(() => {
    if (!socket) return;
    if (Date.now() - heardAt > SILENT_TOO_LONG) retry();
    else sayHere();
  }, SAY_HERE_EVERY);

  function onVisibility() {
    clearTimeout(hiddenTimer);
    if (document.hidden) {
      hiddenTimer = window.setTimeout(() => {
        clearTimeout(retryTimer);
        disconnect();
      }, HIDDEN_TOO_LONG);
    } else {
      connect();
    }
  }

  function onOnline() {
    failures = 0;
    retry();
  }

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
  // A connection does not notice by itself that the wifi is gone.
  window.addEventListener('offline', retry);
  connect();

  return {
    showProject(id: string | null) {
      projectId = id;
      sayHere();
    },
    close() {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', retry);
      clearInterval(beat);
      clearTimeout(retryTimer);
      clearTimeout(hiddenTimer);
      disconnect();
    },
  };
}
