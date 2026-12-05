import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Smartphone, Briefcase, BookOpen, WifiOff, RefreshCw, Receipt, LayoutDashboard, Check } from 'lucide-react';
import { SampleTag } from '@/components/Labels';
import { useStore } from '@/store';

/**
 * Landing in the AristaTerra editorial style (light canvas, giant centered serif
 * headline, centered pill nav, full-bleed photo fading into the page) rendered
 * with the TypeUI Organic token set. Photos are self-hosted static assets.
 */
export function Landing() {
  const { t } = useTranslation();
  const setPersona = useStore((s) => s.setPersona);
  const personas = [
    { id: 'officer', to: '/officer', Icon: Smartphone, title: t('common.personaOfficer'), body: 'অফলাইনে সংগ্রহ, ভয়েস এন্ট্রি, সিঙ্ক লাইট — এক ট্যাপে এক সদস্য।', card: 'bg-brand text-ink', border: '2px solid var(--color-brand-medium)' },
    { id: 'manager', to: '/manager', Icon: Briefcase, title: t('common.personaManager'), body: 'লাইভ ড্যাশবোর্ড, ঝুঁকি তালিকা, দ্বন্দ্ব নিষ্পত্তি ও সাপ্তাহিক সারাংশ।', card: 'bg-card text-ink', border: '1px solid var(--color-hairline)' },
    { id: 'borrower', to: '/p', Icon: BookOpen, title: t('common.personaBorrower'), body: 'বাংলা পাসবই, QR স্ন্যাপশট, প্রিন্ট স্লিপ ও সিমুলেটেড ফোন।', card: 'bg-band text-cream', border: '1px solid #3a3a3a' },
  ];
  const steps = [
    { Icon: WifiOff, title: 'অফলাইনে সংগ্রহ', body: 'কেন্দ্রের গ্রিডে ট্যাপ, আংশিক কীপ্যাড, সোয়াইপে অনুপস্থিত।' },
    { Icon: RefreshCw, title: 'সিঙ্ক ও লাইট', body: 'সংযোগ ফিরলেই ব্যাচ পাঠানো হয়; চার অবস্থার লাইট।' },
    { Icon: Receipt, title: 'রসিদ ও পাসবই', body: 'বাংলা রসিদ SMS-এ, পাসবইয়ে QR স্ন্যাপশট।' },
    { Icon: LayoutDashboard, title: 'ম্যানেজার ড্যাশবোর্ড', body: 'সার্ভার ভিউ থেকে KPI সাথে সাথে নড়ে।' },
  ];
  const promises = [
    'ফোন ও সার্ভারের আলাদা ভিউ; সিঙ্ক হলেই মিলে যায়',
    'লেজার শুধু append; সংশোধন নতুন ইভেন্ট হিসেবে',
    'বন্যা সতর্কতায় টোন, প্ল্যান ও ঝুঁকি বদলে যায়',
    'প্রতিটি নমুনা ও সিমুলেটেড ফলাফল স্ক্রিনে চিহ্নিত',
  ];
  return (
    <div className="relative">
      {/* ---- Hero: light canvas + faint column guides + centered editorial type ---- */}
      <section className="relative overflow-hidden bg-page">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{ backgroundImage: 'linear-gradient(to right, var(--color-hairline) 1px, transparent 1px)', backgroundSize: '25% 100%' }}
        />
        <div className="relative mx-auto max-w-[1400px] px-4 pb-12 pt-16 text-center">
          <span className="badge badge-brand">নমুনা ডেটা · Round 1 মকআপ</span>
          <h1 className="h1 mx-auto mt-6 max-w-4xl" style={{ fontSize: 62, lineHeight: 1.12 }}>
            কাগজের পাসবই থেকে<br />বিশ্বাসযোগ্য ডিজিটাল খবর।
          </h1>
          <p className="body-lg mx-auto mt-6 max-w-2xl text-body">
            টাকার খবর মাইক্রোফাইন্যান্স শাখার সংগ্রহ, সঞ্চয় ও পাসবইকে এক জায়গায় আনে — অফলাইনেও কাজ করে, সিঙ্ক হলেই সবাই একই হিসাব দেখে।
          </p>
          <p className="sm mx-auto mt-3 max-w-xl text-muted">
            এই ডেমোতে কোনো সার্ভার, ডেটাবেস বা AI নেই; সব কিছু ব্রাউজারের মেমোরিতে সিমুলেট করা।
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-6">
            <Link
              to="/officer"
              onClick={() => setPersona('officer')}
              className="btn btn-lg rounded-full bg-teal text-cream"
              style={{ border: '1px solid var(--color-teal)' }}
            >
              ডেমো শুরু করুন <ArrowRight size={18} />
            </Link>
            <Link to="/about-mockup" className="sm font-medium text-ink underline decoration-brand-medium decoration-2 underline-offset-4 hover:text-brand-strong">
              কী আসল, কী সিমুলেটেড
            </Link>
          </div>
        </div>

        {/* ---- Full-bleed photo fading up into the canvas ---- */}
        <div className="relative h-[420px] sm:h-[620px]">
          <img
            src="/img/hero-group.jpg"
            alt="পাসবই হাতে সদস্যরা — প্রতীকী ছবি"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ filter: 'saturate(0.95)', objectPosition: 'center 40%' }}
          />
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(to bottom, var(--color-page) 0%, rgba(245,245,245,0.6) 14%, rgba(245,245,245,0) 44%)' }}
          />
          <div className="absolute inset-0 bg-teal/10" />
          <span className="xs absolute bottom-2 right-3 rounded-full bg-band/60 px-3 py-1 text-cream">
            প্রতীকী ছবি · AI-জেনারেটেড (Gemini)
          </span>
        </div>
      </section>

      {/* ---- Persona cards: sharp rectangles overlapping the photo ---- */}
      <section className="relative mx-auto -mt-24 max-w-[1400px] px-4">
        <div className="grid gap-4 md:grid-cols-3">
          {personas.map(({ id, to, Icon, title, body, card, border }) => (
            <Link key={id} to={to} onClick={() => setPersona(id)} className={`rounded-none p-6 ${card}`} style={{ border }}>
              <Icon size={24} />
              <p className="h4 mt-3" style={{ color: 'inherit' }}>{title}</p>
              <p className="sm mt-2 opacity-80">{body}</p>
              <span className="sm mt-4 inline-flex items-center gap-1 font-medium">খুলুন <ArrowRight size={14} /></span>
            </Link>
          ))}
        </div>
      </section>

      {/* ---- Story: copy + second photo ---- */}
      <section className="mx-auto grid max-w-[1400px] items-center gap-10 px-4 py-16 lg:grid-cols-2">
        <div>
          <h2 className="h2">প্রথম সংগ্রহ থেকে রিপোর্ট পর্যন্ত।</h2>
          <p className="body-lg mt-4 text-body">
            একই চার ধাপ প্রতিটি শাখা অনুসরণ করে — কোনো কনসালট্যান্ট নেই, নতুন করে ফরম্যাট নেই, অডিটের সময় কোনো চমক নেই।
          </p>
          <ul className="mt-6 space-y-3">
            {promises.map((p) => (
              <li key={p} className="sm flex items-start gap-2 text-body">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-strong"><Check size={12} /></span>
                {p}
              </li>
            ))}
          </ul>
          <Link to="/about-mockup" className="btn btn-primary mt-7">২০টি ফিচারের তালিকা <ArrowRight size={16} /></Link>
        </div>
        <figure className="overflow-hidden rounded-xxl" style={{ border: '1px solid var(--color-hairline)' }}>
          <img src="/img/loan-handover-hd.jpg" alt="কিস্তি হস্তান্তর — প্রতীকী ছবি" className="h-[320px] w-full object-cover" />
          <figcaption className="xs bg-card px-4 py-2 text-muted">প্রতীকী ছবি — ডেমো ডেটা নয়। সংগ্রহ ও পাসবইয়ের গল্প বোঝাতে ব্যবহৃত।</figcaption>
        </figure>
      </section>

      {/* ---- Four steps ---- */}
      <section className="mx-auto max-w-[1400px] px-4 pb-16">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ Icon, title, body }, i) => (
            <div key={title} className="text-center">
              <span className="badge badge-brand">ধাপ {['১', '২', '৩', '৪'][i]}</span>
              <div className="mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-soft text-brand-strong"><Icon size={19} /></div>
              <p className="h5 mt-3">{title}</p>
              <p className="sm mt-2 text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---- Dark feature band ---- */}
      <section className="band-dark mx-4 py-14 text-cream">
        <div className="mx-auto max-w-5xl px-4 text-center">
          <h2 className="h2" style={{ color: 'var(--color-cream)' }}>সততার সাথে সিমুলেটেড।</h2>
          <p className="sm mx-auto mt-3 max-w-2xl text-cream/70">
            যেখানে বাস্তব লজিক ব্রাউজারে চালানো যায় (ব্যালেন্স, ক্যাশ মিল, টেমপ্লেট) সেখানে আসল লজিক চলে। যেখানে AI বা সার্ভার লাগবে, সেখানে পূর্বলিখিত নমুনা ফলাফল — এবং প্রতিটি স্ক্রিনে তা লেখা থাকে।
          </p>
          <div className="mt-8 grid gap-4 text-left sm:grid-cols-3">
            {[
              ['অফলাইন-ফার্স্ট', 'ফোন ও সার্ভারের আলাদা ভিউ; সিঙ্ক হলেই মিলে যায়।'],
              ['tamper-proof', 'লেজার শুধু append; সংশোধন নতুন ইভেন্ট হিসেবে।'],
              ['দুর্যোগ মোড', 'বন্যা সতর্কতায় টোন, প্ল্যান ও ঝুঁকি বদলে যায়।'],
            ].map(([title, body]) => (
              <div key={title} className="rounded-none bg-teal p-4">
                <p className="h6" style={{ color: 'var(--color-cream)' }}>{title}</p>
                <p className="sm mt-2 text-cream/80">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto max-w-[1400px] px-4 py-10">
        <div className="hairline-t flex flex-wrap items-center justify-between gap-3 pt-6">
          <SampleTag />
          <p className="xs text-muted">© ২০২৬ টাকার খবর · MIT · frontend-only mockup</p>
        </div>
      </footer>
    </div>
  );
}
