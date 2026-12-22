// Copying and pasting on the website, with an honest answer about whether it worked.
//
//   await copyOnWeb('K7Q2MX') → true only if the browser really copied it
//   await pasteOnWeb()        → the copied text ('' if there's none), or null if we weren't allowed
//
// Why not expo-clipboard here? On web its copy says "done" even when the browser refused, and
// its paste can ask permission twice.
//
// iPhones only allow either one DURING a tap, so call these first thing in the button's onPress,
// with nothing awaited before them.

export async function copyOnWeb(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // refused, or a browser without a clipboard
  }
}

export async function pasteOnWeb(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
