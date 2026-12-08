#!/bin/sh
# DCI-T10: a passing command. stdout carries UTF-8, an ANSI colour, one byte that is not UTF-8 (\377) and no final
# newline, so a wrapper that decodes or re-encodes the text breaks byte equality; then one stderr line after a pause.
printf 'alpha\ncaf\303\251 \033[31mred\033[0m \377\nno newline at end'
sleep 0.3
printf 'to-stderr\n' >&2
exit 0
