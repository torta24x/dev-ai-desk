#!/bin/sh
# DCI-T11: a failing command; its exit code 3 must come through the wrapper unchanged.
echo 'about to fail'
sleep 0.1
exit 3
