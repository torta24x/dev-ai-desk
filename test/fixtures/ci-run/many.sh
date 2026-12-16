#!/bin/sh
# DCI-T13: forty stage lines 50 ms apart, so run.json is rewritten many times while a reader loops on it.
i=0
while [ $i -lt 40 ]; do
  echo "== stage $i"
  echo "some output for stage $i"
  sleep 0.05
  i=$((i + 1))
done
exit 0
