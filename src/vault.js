// Educational demo only: all data and the key are lost on refresh.
// Authorization is simulated in this module and is not a security boundary.
const seed = [
  {
    id: "n1",
    title: "A little space to think",
    category: "Personal",
    date: "Nov 28, 2026",
    role: "Owner",
    body: "A quiet reminder to make room for the things that matter.\n\nA few things I want to carry into next week:\n\n• Make time to learn something just for the joy of it.\n• Leave space between the busy moments.\n• Keep showing up, even when progress feels small.\n\nGood things take time. This is your space to figure it out.",
  },
  {
    id: "n2",
    title: "Ideas for the weekend",
    category: "Personal",
    date: "Nov 26, 2026",
    role: "Owner",
    body: "A long walk, a good coffee, and a book I have been meaning to finish.",
  },
  {
    id: "n3",
    title: "Project north star",
    category: "Work",
    date: "Nov 24, 2026",
    role: "Editor",
    body: "Build thoughtfully. Make the important things simple, clear and accessible.",
  },
  {
    id: "n4",
    title: "Reading list",
    category: "Shared",
    date: "Nov 20, 2026",
    role: "Viewer",
    body: "Designing Data-Intensive Applications\nThe Creative Act\nA Philosophy of Software Design",
  },
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function encryptText(key, body) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(body),
  );
  return { iv, ciphertext };
}

export async function decryptText(key, { iv, ciphertext }) {
  return decoder.decode(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext),
  );
}

export function createVault() {
  let keyPromise;
  let recordsPromise;
  const getKey = () =>
    (keyPromise ??= crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ));

  async function encrypt(body) {
    return encryptText(await getKey(), body);
  }

  async function records() {
    return (recordsPromise ??= Promise.all(
      seed.map(async ({ body, ...metadata }) => ({
        ...metadata,
        ...(await encrypt(body)),
      })),
    ));
  }

  async function load({ fail = false } = {}) {
    await wait(450);
    if (fail) throw new Error("The demo service is temporarily unavailable.");
    const encrypted = await records();
    return Promise.all(
      encrypted.map(async ({ iv, ciphertext, ...metadata }) => ({
        ...metadata,
        body: await decryptText(await getKey(), { iv, ciphertext }),
      })),
    );
  }

  async function save(note) {
    const encrypted = await records();
    const index = encrypted.findIndex((item) => item.id === note.id);
    if (index < 0) throw new Error("This note could not be found.");
    if (encrypted[index].role === "Viewer")
      throw new Error("Viewer access does not allow editing.");
    const ciphertext = await encrypt(note.body);
    encrypted[index] = {
      ...encrypted[index],
      title: note.title,
      date: "Just now",
      ...ciphertext,
    };
    return { ...note, date: "Just now" };
  }

  async function create() {
    const encrypted = await records();
    const note = {
      id: crypto.randomUUID(),
      title: "Untitled note",
      category: "Personal",
      date: "Just now",
      role: "Owner",
      body: "",
    };
    const { body, ...metadata } = note;
    encrypted.unshift({ ...metadata, ...(await encrypt(body)) });
    return note;
  }

  return { load, save, create };
}
