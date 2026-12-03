# Changelog

## Unreleased

### The desktop app's identity is now `com.meros.rfdeck`

It was `com.rfdeck.desktop`. Your data stays where it is: the database and
settings are kept in the same folder, which is named after the app, not its id.

- **Windows:** the new version installs as a separate app. Uninstall the old
  RFDeck by hand (Settings → Apps), after the new one is installed; your data
  is not removed with it.
- **macOS:** the system treats it as a new app, so it asks again for the
  microphone and for access to the local network.
