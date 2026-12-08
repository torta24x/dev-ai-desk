#!/bin/sh
# DCI-T12: generic stage lines (`== title` as dev-nightly prints, and GitHub-style ::group::). Kind guessed: gate.
echo 'warming up'
echo '== one (10:00:00)'
sleep 0.2
echo 'inside one'
echo '== two'
sleep 0.3
echo '::group::three'
echo 'inside three'
echo '::endgroup::'
exit 0
