// The order matters. For a push to a closed app Android starts this bundle
// without a screen: expo-router only registers the root component and never
// loads the routes, so the push task has to be defined here, not in a layout.
import "./src/lib/polyfills";
import "./src/push/background";
import "expo-router/entry";
