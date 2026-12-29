export default function Footer() {
  return (
    <footer className="mt-8 py-11 px-5 sm:px-10 lg:px-14 xl:px-20 bg-[#421827] text-[#F8E9EE] text-center border-t border-[rgba(255,235,241,0.12)]">
      <div className="w-full flex flex-col items-center gap-4">
        {/* Brand row */}
        <div className="flex items-center gap-2.5 font-extrabold text-base text-white">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#F0D9E1] to-[#D9AEBE] text-[#542037] grid place-items-center font-black text-sm">
            E
          </div>
          <span>Event Manager</span>
        </div>

        {/* Links */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-[#F0C7D4]">
          <a href="#services" className="hover:text-white transition-colors">
            About Us
          </a>
          <span>·</span>
          <a href="#services" className="hover:text-white transition-colors">
            Contact
          </a>
          <span>·</span>
          <a href="#services" className="hover:text-white transition-colors">
            Services
          </a>
          <span>·</span>
          <a href="#services" className="hover:text-white transition-colors">
            Privacy Policy
          </a>
          <span>·</span>
          <a href="#services" className="hover:text-white transition-colors">
            Terms of Service
          </a>
        </div>

        {/* Copyright (preserved verbatim) */}
        <p className="text-[11px] text-[#D8B9C5] mt-2">
          © 2026 Event Manager. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
