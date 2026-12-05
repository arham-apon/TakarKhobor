import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/Display';
import { SampleTag, DemoLabel } from '@/components/Labels';
import { Card } from '@/components/Card';

const ROWS = [
  ['১', 'One-tap collection', 'আসল', 'ইন-মেমোরি ইভেন্ট লগ; ব্যালেন্স রিকম্পিউট'],
  ['২', 'Voice & text entry', 'স্ক্রিপ্টেড AI, আসল চেক', 'পূর্বলিখিত ট্রান্সক্রিপ্ট; নাম ও অ্যামাউন্ট চেক লাইভ'],
  ['৩', 'Offline + sync lights', 'সিমুলেটেড নেটওয়ার্ক, আসল স্টেট মেশিন', 'ব্রাউজার online/offline + ম্যানুয়াল সুইচ'],
  ['৪', 'Smart Visit Plan', 'স্ক্রিপ্টেড AI, আসল এডিট', 'পূর্বলিখিত ভেরিয়েন্ট; রিঅর্ডার/অনুমোদন আসল'],
  ['৫', 'Cash Match', 'আসল', 'ইন-মেমোরি লগ থেকে হিসাব'],
  ['৬', 'Savings deposit', 'আসল', '#১ এর মতো'],
  ['৭', 'Passbook', 'আসল', 'লগ থেকে ডেরাইভ; QR-এ স্ন্যাপশট'],
  ['৮', 'Print slip', 'আসল', 'ব্রাউজার প্রিন্ট'],
  ['৯', 'Receipt SMS', 'আসল টেমপ্লেট, সিমুলেটেড ডেলিভারি', 'বাংলা টেমপ্লেট ইন-মেমোরি লগে'],
  ['১০', 'Reminders + voice', 'আসল টেমপ্লেট; প্রি-রেকর্ডেড অডিও', 'টেমপ্লেট টেক্সট; লেবেলযুক্ত ক্লিপ'],
  ['১১', 'Balance check SMS', 'আসল', 'টাইপ করা টেক্সটে প্যাটার্ন ম্যাচ'],
  ['১২', 'Risk Radar', 'স্ক্রিপ্টেড ML', 'পূর্বলিখিত স্কোর; বেঞ্চমارك উদাহরণ'],
  ['১৩', 'Entry Guard', 'আসল নিয়ম + স্ক্রিপ্টেড মডেল ফ্ল্যাগ', 'টাইপো নিয়ম লাইভ; ড্রিফট ফ্ল্যাগ পূর্বলিখিত'],
  ['১৪', 'Conflict review', 'স্ক্রিপ্টেড ইভেন্ট, আসল নিষ্পত্তি', 'ডিরেক্টর দ্বিতীয় কর্মকর্তার এন্ট্রি দেয়'],
  ['১৫', 'Dashboard + CSV', 'আসল', 'KPI লাইভ; CSV ব্রাউজারে তৈরি'],
  ['১৬', 'Weekly brief', 'স্ক্রিপ্টেড টেক্সট, আসল সংখ্যা', 'টেমপ্লেটে লাইভ KPI বসে'],
  ['১৭', 'Disaster Mode', 'স্ক্রিপ্টেড ফিড, আসল সুইচিং', 'বন্যা সতর্কতা; ব্যানার/প্ল্যান/ঝুঁকি বদলায়'],
  ['১৮', 'Tamper-proof record', 'আসল', 'append-only লগ; সংশোধন নতুন ইভেন্ট'],
  ['১৯', 'Loan schedule', 'আসল', '৪৬ সপ্তাহের কিস্তি গণিত'],
  ['২০', 'Sample-data labels', 'আসল', 'গ্লোবাল ব্যানার + প্রতি স্ক্রিনে ট্যাগ'],
];

export function About() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/" className="btn btn-ghost btn-sm mb-4"><ArrowLeft size={16} /> হোম</Link>
      <PageHeader title="এই মকআপ কীভাবে কাজ করে" sub="কোনটি আসল ফ্রন্টএন্ড লজিক, কোনটি পূর্বলিখিত সিমুলেশন — সম্পূর্ণ তালিকা।" tag={<SampleTag />} />
      <Card className="overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr><th>#</th><th>ফিচার</th><th>মকআপে</th><th>পদ্ধতি</th></tr>
          </thead>
          <tbody>
            {ROWS.map(([n, name, kind, method]) => (
              <tr key={n}>
                <td>{n}</td>
                <td className="font-medium text-ink">{name}</td>
                <td>{kind}</td>
                <td className="text-muted">{method}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <h3 className="h5">চারটি নিয়ম</h3>
          <ul className="sm mt-3 list-disc space-y-2 pl-5 text-body">
            <li>কিছুই ব্রাউজারের বাইরে যায় না — নেটওয়ার্ক, ডেটাবেস বা স্টোরেজ নেই।</li>
            <li>১১ ডিসেম্বরের আগে কোনো AI/ML কোড নেই; সব “AI” ফলাফল পূর্বলিখিত নমুনা।</li>
            <li>যা সিমুলেটেড, তা স্ক্রিনে লেখা থাকে।</li>
            <li>ডেটার আকৃতি আসল API-এর মতোই — পরে শুধু সোর্স বদলাবে।</li>
          </ul>
        </Card>
        <Card className="p-5">
          <h3 className="h5">লেবেলগুলো</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <SampleTag />
            <DemoLabel text="ডেমো: স্ক্রিপ্ট করা ট্রান্সক্রিপ্ট" />
            <DemoLabel text="ডেমো: পূর্বলিখিত AI পরিকল্পনা" />
            <DemoLabel text="ডেমো: AI লেখার নমুনা" />
            <span className="badge badge-warning">উদাহরণ</span>
            <span className="badge badge-neutral">সিমুলেটেড — আসল SMS পাঠানো হয়নি</span>
          </div>
          <p className="xs mt-3 text-muted">ডেমো ঘড়ি: সোমবার ২১ ডিসেম্বর ২০২৬, সকাল ৭:৩০ (Asia/Dhaka)। রিলোড করলে সব রিসেট।</p>
        </Card>
      </div>
    </div>
  );
}
