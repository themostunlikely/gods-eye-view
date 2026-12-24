# Apple Maps reference view

The Apple Maps view is a separate, switchable geographic reference at `apple-map.html`. It does not replace the Cesium globe or alter any Odin-Thor geometry, coordinates, calculations, inputs, thresholds, or research records.

## Enable MapKit JS

1. Sign in to the Apple Developer account.
2. Create a Maps token with token type **MapKit JS**.
3. Restrict the token to the website domain `themostunlikely.github.io`.
4. Open God's Eye View and choose **APPLE MAPS**.
5. Paste the Maps token and select **Save on this device & open map**.

Apple's current instructions: https://developer.apple.com/documentation/mapkitjs/creating-a-maps-token

The token is stored in the current browser's local storage so the user does not have to paste it on every visit. It is a domain-restricted Maps token, not the private signing key. Never commit a token or private key to this repository. Clear the saved token from the Apple Maps page or revoke it in the Apple Developer account.

## Scope and limits

- Apple MapKit JS is used through Apple's official CDN and API.
- Map types: standard, satellite, and hybrid.
- Coordinate navigation is a view-only convenience.
- No Apple map tiles or map data are downloaded, cached, extracted, or republished.
- No Apple Maps data is fed into Odin model calculations.
- The existing Cesium globe remains the primary Odin visualization.
