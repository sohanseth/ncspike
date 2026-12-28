// The pilot's device side (assignment 06, Claude Code): the protected vault, the share sheet and the pilot's reminders.
// On the iPhone these are the app's TodayDevice plugin (ios/App/App/Plugins/TodayDevicePlugin.swift): one file per space
// in the app's own container, protected while the phone is locked and left out of backups; reminders under their own
// prefix, so Your week's heads-ups are never touched; the system share sheet. In a browser (development only) the vault
// is the page's storage, which is not protected, and there are no reminders.
//
// Spaces: the phone's own ("device"), or one per signed-in account. Signing out closes the account's space and
// replaces its reminders with the phone's own; nothing is copied between spaces.
import { notificationsFor, parse, serialise, emptyPilot, type PilotState } from "./pilot";

export interface TodayDevice {
  kind: "protected" | "browser" | "app-without-vault";
  read(context: string): Promise<string | null>;
  write(context: string, json: string): Promise<void>;
  erase(context: string): Promise<void>;
  remind(items: { id: string; at: string; title: string; body: string }[]): Promise<number>;
  share(text: string): Promise<"handed" | "cancelled">;
}
interface TodayDevicePlugin {
  read(o: { context: string }): Promise<{ json: string | null }>;
  write(o: { context: string; json: string }): Promise<void>;
  erase(o: { context: string }): Promise<void>;
  remind(o: {
    items: { id: string; at: string; title: string; body: string }[];
  }): Promise<{ set: number }>;
  share(o: { text: string }): Promise<{ completed: boolean }>;
}

const KEY = (context: string) => `nc.today.v1/${context}`;
const SAFE = /^[a-z0-9-]{1,64}$/;

function browserStore(): Pick<TodayDevice, "read" | "write" | "erase"> {
  const ls = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  return {
    read: async (c) => ls()?.getItem(KEY(c)) ?? null,
    write: async (c, json) => void ls()?.setItem(KEY(c), json),
    erase: async (c) => void ls()?.removeItem(KEY(c)),
  };
}
async function browserShare(text: string): Promise<"handed" | "cancelled"> {
  const nav = typeof navigator !== "undefined" ? navigator : null;
  if (nav?.share) {
    try {
      await nav.share({ text });
      return "handed";
    } catch {
      return "cancelled";
    }
  }
  try {
    await nav?.clipboard?.writeText(text);
    return "handed"; // copied for the parent to paste: still only an attempt
  } catch {
    return "cancelled";
  }
}

/** The app's plugin when this build has it; the page's storage otherwise (and said so). */
export async function todayDevice(): Promise<TodayDevice> {
  try {
    const { Capacitor, registerPlugin } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("TodayDevice")) {
      const p = registerPlugin<TodayDevicePlugin>("TodayDevice");
      return {
        kind: "protected",
        read: async (context) => (await p.read({ context })).json ?? null,
        write: (context, json) => p.write({ context, json }),
        erase: (context) => p.erase({ context }),
        remind: async (items) => (await p.remind({ items })).set,
        share: async (text) => ((await p.share({ text })).completed ? "handed" : "cancelled"),
      };
    }
    if (Capacitor.isNativePlatform())
      return {
        kind: "app-without-vault",
        ...browserStore(),
        remind: async () => 0,
        share: browserShare,
      };
  } catch {
    /* not in the app */
  }
  return { kind: "browser", ...browserStore(), remind: async () => 0, share: browserShare };
}

/** Open one space: what was saved there, or a fresh start and why. */
export async function openSpace(
  device: TodayDevice,
  context: string,
): Promise<{ state: PilotState; error: string }> {
  if (!SAFE.test(context))
    return { state: emptyPilot("device"), error: "That space name isn't allowed." };
  try {
    return parse(await device.read(context), context);
  } catch {
    return {
      state: emptyPilot(context),
      error: "Today couldn't be read from this phone. Nothing was changed.",
    };
  }
}

/** Save the space and set its reminders (which replaces every reminder the pilot set before). */
export async function saveSpace(
  device: TodayDevice,
  s: PilotState,
): Promise<{ ok: boolean; reminders: number }> {
  try {
    await device.write(s.context, serialise(s));
  } catch {
    return { ok: false, reminders: 0 };
  }
  let reminders = 0;
  try {
    reminders = await device.remind(notificationsFor(s));
  } catch {
    /* reminders are a convenience; the change is saved */
  }
  return { ok: true, reminders };
}

/** Sign-in or sign-out changed whose space is open: close the old one, open the new one and replace the reminders.
 *  Nothing is carried across. */
export async function switchSpace(
  device: TodayDevice,
  toContext: string,
): Promise<{ state: PilotState; error: string; reminders: number }> {
  const opened = await openSpace(device, toContext);
  let reminders = 0;
  try {
    reminders = await device.remind(notificationsFor(opened.state));
  } catch {
    /* as above */
  }
  return { ...opened, reminders };
}

/** Delete everything in a space, its file and its reminders. */
export async function eraseSpace(device: TodayDevice, context: string): Promise<void> {
  await device.erase(context);
  await device.remind([]);
}
