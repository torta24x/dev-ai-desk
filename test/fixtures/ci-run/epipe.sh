#!/bin/sh
# N4: one line, a pause (the test closes the wrapper's stdout here, as `ci-run … | head -1` does), then 200 more
# lines and exit 3. The wrapper must survive EPIPE on its own stdout, keep logging, and still exit 3.
echo first
sleep 0.3
i=0
while [ $i -lt 200 ]; do echo "later line $i"; i=$((i + 1)); done
exit 3
