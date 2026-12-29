#!/bin/bash
# one place in the queue: the two versions not run before, then the new app
cd "$(dirname "$0")"
timeout 2700 node lib.mjs throwaway 11.16.0; echo "11.16.0 exit $?"
timeout 2700 node lib.mjs throwaway 11.17.1; echo "11.17.1 exit $?"
timeout 3600 node lib.mjs new 11.18.0; echo "new exit $?"
