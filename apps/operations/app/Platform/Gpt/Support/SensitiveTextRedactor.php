<?php

namespace App\Platform\Gpt\Support;

/**
 * Removes contact details, secrets and precise locations from text. The same
 * rules run on what the model is sent and on what it returns (BR-AI-004).
 */
final class SensitiveTextRedactor
{
    /** Order matters: secrets and coordinates can contain phone-like digit runs. */
    private const PATTERNS = [
        '/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/' => '[REDACTED_EMAIL]',
        '/\beyJ[\w-]+\.[\w-]+\.[\w-]+/' => '[REDACTED_SECRET]',
        '/\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{8,}/i' => '[REDACTED_SECRET]',
        '/\bbearer\s+[A-Za-z0-9._~+\/=-]{8,}/i' => '[REDACTED_SECRET]',
        '/\b(?:password|passwd|passcode|pwd|pin|secret(?:[ _-]?key)?|api[ _-]?key|access[ _-]?token|token)\s*[:=]\s*\S+/i' => '[REDACTED_SECRET]',
        '/\btoken[-_\s]+(?=[A-Za-z0-9._-]*\d)[A-Za-z0-9._-]{8,}/i' => '[REDACTED_SECRET]',
        // Decimal pairs with three or more places, optionally labelled or with N/E suffixes.
        '/(?:\blat(?:itude)?\s*[:=]?\s*)?-?\d{1,3}\.\d{3,}\s*(?:°)?\s*[NS]?\s*(?:[,;\/]\s*(?:l(?:on|ng|ong|ongitude)\s*[:=]?\s*)?|\s+l(?:on|ng|ong|ongitude)\s*[:=]?\s*)-?\d{1,3}\.\d{3,}(?:\s*(?:°)?\s*[EW]\b)?/i' => '[REDACTED_GPS]',
        // Philippine mobile, then landline with area code, then E.164, then 3-3-4.
        '/(?<![\w.])(?:\+?63|0)[\s.-]?\(?9\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/' => '[REDACTED_PHONE]',
        '/(?<![\w.])(?:\(0\d{1,2}\)|0\d{1,2}[\s.-])[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)/' => '[REDACTED_PHONE]',
        '/(?<!\w)\+\d(?:[\s().-]?\d){7,14}(?!\d)/' => '[REDACTED_PHONE]',
        '/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/' => '[REDACTED_PHONE]',
    ];

    /** Structured fields whose value is private whatever it looks like. */
    private const PRIVATE_KEY = '/(?:password|passcode|secret|token|api_?key|phone|mobile_?(?:no|number)|contact|e-?mail|latitude|longitude|coordinates?|^lat$|^lng$|^lon$|^gps)/i';

    public function text(?string $text): string
    {
        if ($text === null || $text === '') {
            return '';
        }

        // preg_replace returns null on malformed UTF-8; fail closed, never open.
        return trim(preg_replace(array_keys(self::PATTERNS), array_values(self::PATTERNS), $text) ?? '[REDACTED]');
    }

    public function value(mixed $value): mixed
    {
        if (is_string($value)) {
            return $this->text($value);
        }
        if (! is_array($value)) {
            return $value;
        }

        $clean = [];
        foreach ($value as $key => $item) {
            $clean[$key] = is_string($key) && preg_match(self::PRIVATE_KEY, $key) === 1
                ? '[REDACTED]'
                : $this->value($item);
        }

        return $clean;
    }
}
