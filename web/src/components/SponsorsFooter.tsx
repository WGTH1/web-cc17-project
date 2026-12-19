"use client";

export function SponsorsFooter() {
  return (
    <footer className="px-3 sm:px-4 md:px-5 pt-2 pb-4 text-center">
      <div className="font-display font-bold text-[11px] tracking-[0.28em] text-[#e9d5ff] mb-3 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
        Sponsored by
      </div>

      <div className="inline-flex flex-col md:flex-row items-center justify-center gap-3 md:gap-7 px-3.5 sm:px-5 py-3.5 sm:py-4 md:px-8 md:py-3.5 bg-white rounded-[22px] sm:rounded-[24px] max-w-full shadow-[0_0_0_3px_#e9d5ff,0_0_0_7px_rgba(255,255,255,0.2),0_14px_30px_rgba(12,4,36,0.45)]">
        {/* Host */}
        <img
          src="/assets/sponsors/clickcamp17-full.png"
          alt="Click Camp 17"
          className="block w-auto h-[64px] sm:h-[78px] md:h-[104px] object-contain shrink-0"
        />

        {/* Divider */}
        <span className="block w-4/5 h-[1.5px] md:w-[1.5px] md:h-auto md:self-stretch md:my-1.5 bg-[#d8b4fe] shrink-0" />

        {/* Sponsor Tiers (exact official tiers & relative proportions from hackathon-clickcamp17.vercel.app) */}
        <div className="flex flex-col items-center gap-2.5 md:gap-2">
          {/* Tier 1 */}
          <div className="flex flex-wrap items-center justify-center gap-4 md:gap-9">
            <img
              src="/assets/sponsors/egat.png"
              alt="กฟผ. การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย"
              className="block w-auto h-[34px] md:h-[46px] object-contain"
            />
            <img
              src="/assets/sponsors/exxonmobil.png"
              alt="ExxonMobil"
              className="block w-auto h-[28px] md:h-[38px] object-contain"
            />
          </div>

          {/* Tier 2 */}
          <div className="flex flex-wrap items-center justify-center gap-3 md:gap-5">
            <img
              src="/assets/sponsors/ncsa-short.svg"
              alt="NCSA"
              className="block w-auto h-[30px] md:h-[40px] object-contain"
            />
            <img
              src="/assets/sponsors/aiat-logo.png"
              alt="AIAT สมาคมปัญญาประดิษฐ์ประเทศไทย"
              className="block w-auto h-[18px] md:h-[24px] object-contain"
            />
            <img
              src="/assets/sponsors/superai.png"
              alt="Super AI Engineer"
              className="block w-auto h-[34px] md:h-[46px] object-contain"
            />
            <span className="hidden sm:block w-[1.5px] h-7 bg-[#d8b4fe] shrink-0" />
            <img
              src="/assets/sponsors/camphub.png"
              alt="CAMPHUB"
              className="block w-auto h-[17px] md:h-[23px] object-contain"
            />
          </div>

          {/* Tier 3 */}
          <div className="flex flex-wrap items-center justify-center gap-3 md:gap-7">
            <img
              src="/assets/sponsors/nongpho.png"
              alt="หนองโพ"
              className="block w-auto h-[19px] md:h-[24px] object-contain"
            />
            <img
              src="/assets/sponsors/tripetch-isuzu.png"
              alt="Tri Petch Isuzu Sales"
              className="block w-auto h-[24px] md:h-[32px] object-contain"
            />
            <img
              src="/assets/sponsors/be-engineer.png"
              alt="be-engineer"
              className="block w-auto h-[14px] md:h-[18px] object-contain"
            />
          </div>
        </div>
      </div>

      <p className="mt-3.5 text-[11px] leading-relaxed text-[#d8cef2]/85">
        Click Camp 17 · ภาควิชาวิศวกรรมคอมพิวเตอร์ คณะวิศวกรรมศาสตร์ มหาวิทยาลัยมหิดล
        <br />
        <a
          href="https://hackathon-clickcamp17.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#ffe08a] hover:underline font-semibold"
        >
          Mini Hackathon Click Camp 17
        </a>{" "}
        · โจทย์โดย กฟผ.
      </p>
    </footer>
  );
}
