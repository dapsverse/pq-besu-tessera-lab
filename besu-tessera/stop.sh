#!/usr/bin/env bash
for u in $(systemctl --user list-units --plain --no-legend 'bt-*' 'lab-*' | awk '{print $1}'); do systemctl --user stop "$u"; done; echo stopped
