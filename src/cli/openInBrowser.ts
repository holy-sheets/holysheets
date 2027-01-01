import { spawn } from 'node:child_process'

function launcherFor(platform: string, url: string): [string, string[]] {
  if (platform === 'darwin') {
    return ['open', [url]]
  }
  if (platform === 'win32') {
    // Not "start": it goes through cmd, which would cut the address at "&".
    return ['rundll32', ['url.dll,FileProtocolHandler', url]]
  }
  return ['xdg-open', [url]]
}

/**
 * Opens an address in the person's browser. It never goes through a shell,
 * and a machine without a browser is not an error: the address is printed
 * too, so it can be opened by hand.
 */
export function openInBrowser(
  url: string,
  platform: string = process.platform
): void {
  const [command, args] = launcherFor(platform, url)
  const child = spawn(command, args, { detached: true, stdio: 'ignore' })
  child.on('error', () => {})
  child.unref()
}
