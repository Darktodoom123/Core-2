<?php

namespace App\Platform\Reporting\Support;

final class CsvFormulaGuard
{
    /**
     * Prefix spreadsheet formula payloads (CVE-2014-3524) with an apostrophe,
     * inspecting past leading whitespace and ASCII control characters.
     */
    public static function sanitize(mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        if (is_int($value) || is_float($value)) {
            return (string) $value;
        }

        $text = (string) $value;

        if ($text === '') {
            return '';
        }

        // Neutralize leading tab/CR/LF and any leading whitespace/control chars before =, +, -, @.
        $startsWithControlTrigger = in_array($text[0], ["\t", "\r", "\n"], true);
        $trimmed = preg_replace('/^[\s\x00-\x1F\x7F]+/u', '', $text) ?? ltrim($text, " \t\n\r\0\x0B");
        $startsWithFormulaAfterWhitespace = $trimmed !== '' && in_array($trimmed[0], ['=', '+', '-', '@'], true);

        if ($startsWithControlTrigger || $startsWithFormulaAfterWhitespace) {
            return "'".$text;
        }

        return $text;
    }
}
