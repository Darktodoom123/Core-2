import { describe, expect, it } from 'vitest';
import { credentialText } from '@/components/personnel/credential-line';

const base = {
    name: 'TESDA NC II – Mobile Crane Operation',
    kind_label: 'Operator certification',
    status: 'valid',
    expires_at: '2099-03-04',
    expires_soon: false,
};

describe('credentialText', () => {
    it('names the certificate and its last valid day', () => {
        const { text, isWarning } = credentialText(base);

        expect(text).toMatch(
            /^TESDA NC II – Mobile Crane Operation · valid until .*2099/,
        );
        expect(isWarning).toBe(false);
    });

    it('falls back to the kind when no name is recorded', () => {
        expect(credentialText({ ...base, name: null }).text).toMatch(
            /^Operator certification/,
        );
    });

    it.each([
        [
            { status: 'missing', name: null, expires_at: null },
            /^No certificate recorded$/,
        ],
        [{ status: 'expired', expires_at: '2020-01-01' }, /expired .*2020/],
        [{ status: 'expired' }, /ends .*2099, before this job/],
        [
            { expires_at: '2020-01-01' },
            /expired .*2020, valid at the scheduled start/,
        ],
        [{ status: 'inactive' }, /not active/],
        [{ status: 'not_yet_valid' }, /not valid yet/],
        [{ expires_soon: true }, /expires soon/],
    ])('warns in words for %o', (change, expected) => {
        const { text, isWarning } = credentialText({ ...base, ...change });

        expect(text).toMatch(expected);
        expect(isWarning).toBe(true);
    });

    it('names the chosen day on the roster, where there is no job', () => {
        expect(
            credentialText({ ...base, status: 'expired' }, 'the chosen day')
                .text,
        ).toMatch(/before the chosen day$/);
    });

    it('does not mention a job start on the roster', () => {
        expect(
            credentialText(
                { ...base, expires_at: '2020-01-01' },
                'the chosen day',
            ).text,
        ).toMatch(/expired .*2020, valid on the chosen day$/);
    });

    it('does not warn when the role needs none', () => {
        expect(
            credentialText({ ...base, name: null, status: 'not_required' }),
        ).toEqual({ text: 'No certificate needed', isWarning: false });
    });
});
