#!/bin/sh
# Stands in for `claude auth login` like fake-login.sh, but the account file can come late or never. Knobs (environment):
# STUB_WHO account, STUB_TAG token tag (default new), STUB_GAP seconds between the tokens and .claude.json, STUB_NO_WHO=1 never writes
# .claude.json, STUB_EMPTY_WHO=1 writes {}, STUB_STAY=1 keeps the command running after it wrote (exec: no child holds the pipes).
printf 'Opening browser to sign in...\nIf the browser did not open, visit: https://claude.example/oauth?state=abc\nPaste code here if prompted > '
read code
[ "$code" = "good-code" ] || { echo "Invalid code"; exit 1; }
tag="${STUB_TAG:-new}"
printf '{"claudeAiOauth":{"accessToken":"tok-%s-%s","refreshToken":"ref-%s-%s","expiresAt":1900000000000,"subscriptionType":"max"}}' "$STUB_WHO" "$tag" "$STUB_WHO" "$tag" > "$CLAUDE_CONFIG_DIR/.credentials.json"
[ -n "$STUB_GAP" ] && sleep "$STUB_GAP"
if [ -n "$STUB_EMPTY_WHO" ]; then printf '{}' > "$CLAUDE_CONFIG_DIR/.claude.json"
elif [ -z "$STUB_NO_WHO" ]; then printf '{"oauthAccount":{"accountUuid":"uuid-%s","emailAddress":"%s@example.com","planDisplayName":"Max 20x"}}' "$STUB_WHO" "$STUB_WHO" > "$CLAUDE_CONFIG_DIR/.claude.json"; fi
echo "Login successful"
[ -n "$STUB_STAY" ] && exec sleep 8
exit 0
