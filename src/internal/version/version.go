package version

// Current is the OpenChrome release version shared by the CLI and extension.
// Release builds override it with -ldflags "-X openchrome/internal/version.Current=x.y.z".
var Current = "0.1.0"

// HostName is the native messaging host name registered with the browser.
const HostName = "ai.openchrome.host"

// DevExtensionID is the ID of the unpacked development extension. It is
// derived from the public key pinned in apps/extension/manifest.json.
const DevExtensionID = "ljohjnkpnajohkcndhgjdlcbhohjpnkl"
