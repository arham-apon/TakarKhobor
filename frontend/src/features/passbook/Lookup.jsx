import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepo } from '@/data/hooks';
import { toAsciiDigits } from '@/lib/bn';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import { SampleTag } from '@/components/Labels';

/**
 * Short-code passbook lookup (plan 6.1 step 4). Real matching is attempted first,
 * but for the demo ANY code + number (even "abc / abc") opens the demo passbook.
 */
export function Lookup() {
  const repo = useRepo();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [last4, setLast4] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const b = repo.lookup(toAsciiDigits(code).trim(), toAsciiDigits(last4).trim());
    if (b) navigate(`/p/${b.passbookToken}`);
  };

  return (
    <div className="body-lg mx-auto max-w-md space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h3">পাসবই খুঁজুন</h1>
        <SampleTag />
      </div>

      <Alert tone="info">
        ডেমো: যেকোনো কোড ও নম্বর দিন (যেমন <strong>abc / abc</strong>) — একটি ডেমো পাসবই খুলবে। আসল কোড মিললে সেই সদস্যের পাসবই খোলে।
      </Alert>

      <Card className="p-5">
        <form onSubmit={submit} className="space-y-3">
          <Field label="পাসবই কোড" hint="ডেমোতে যেকোনো কিছু লিখুন, যেমন abc অথবা TK4821">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="যেকোনো কোড (ডেমো), যেমন abc"
              autoComplete="off"
            />
          </Field>
          <Field label="ফোন নম্বরের শেষ ৪ সংখ্যা" hint="ডেমোতে যেকোনো ৪ অক্ষর/সংখ্যা, যেমন abc">
            <Input
              value={last4}
              onChange={(e) => setLast4(e.target.value)}
              placeholder="যেকোনো ৪ সংখ্যা/অক্ষর (ডেমো)"
              autoComplete="off"
            />
          </Field>
          <Button type="submit" block>পাসবই খুলুন</Button>
        </form>
      </Card>

      <p className="sm text-muted">আসল পণ্যে QR লিঙ্ক অনুমান করা যায় না; শর্ট কোডের সাথে দ্বিতীয় যাচাই লাগে (গোপনীয়তা নকশা)।</p>
    </div>
  );
}
