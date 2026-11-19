#!/bin/sh
# Stands in for `claude auth login`: prints a sign-in link, waits for a pasted code, writes the sign-in files.
printf 'Opening browser to sign in...\nIf the browser did not open, visit: \033]8;;https://claude.example/oauth?state=abc\033\\\nPaste code here if prompted > '
read code
[ "$code" = "good-code" ] || { echo "Invalid code"; exit 1; }
printf '{"claudeAiOauth":{"accessToken":"tok-%s","refreshToken":"ref-%s","expiresAt":1900000000000,"subscriptionType":"max"}}' "$STUB_WHO" "$STUB_WHO" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"emailAddress":"%s@example.com","planDisplayName":"Max 20x"}}' "$STUB_WHO" > "$CLAUDE_CONFIG_DIR/.claude.json"
echo "Login successful"
