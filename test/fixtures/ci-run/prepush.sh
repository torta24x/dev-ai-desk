#!/bin/sh
# DCI-T12: the shape of scripts/ci/prepush.sh: `── <name> … ` with no newline while the check runs, then ok or RED,
# and after RED the tail of that check's output. The file name makes the wrapper guess kind prepush.
printf '── gate:one … '; sleep 0.2; echo ok
printf '── gate:two … '; sleep 0.3; echo RED
echo 'Error: boom'
echo '    at line2'
printf '── gate:three … '; sleep 0.1; echo ok
echo 'PRE-PUSH: RED'
exit 1
