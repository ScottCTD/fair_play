/*
CALLING SPEC:
  Expo Router root route.

Behavior:
  - Sends the app root directly to the public sessions floor.
*/

import { Redirect } from "expo-router";

export default function IndexRoute() {
  return <Redirect href="/sessions" />;
}
