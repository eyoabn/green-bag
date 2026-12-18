"use client";

import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from "react";

export type Language = "en" | "am" | "om";

const LANG_STORAGE_KEY = "arenguade_lang";

/** Comprehensive translatable strings for the entire platform (English, Amharic, Afaan Oromo) */
export interface Translations {
  // Navbar & Global
  nav_portfolio: string;
  nav_design_studio: string;
  nav_academy: string;
  nav_workshops: string;
  nav_help: string;
  nav_login: string;
  nav_signup: string;
  nav_my_account: string;
  nav_edit_profile: string;
  nav_sign_out: string;
  nav_admin_console: string;
  nav_teacher_portal: string;
  nav_dashboard: string;
  nav_language_toggle: string;
  nav_call_desk: string;
  nav_home: string;
  nav_portal: string;

  // Hero Section
  hero_badge: string;
  hero_headline: string;
  hero_subline: string;
  hero_cta_portfolio: string;
  hero_cta_design: string;
  hero_trust_1: string;
  hero_trust_2: string;
  hero_trust_3: string;
  hero_stat_1_val: string;
  hero_stat_1_label: string;
  hero_stat_2_val: string;
  hero_stat_2_label: string;
  hero_stat_3_val: string;
  hero_stat_3_label: string;

  // Showcase / Portfolio Section
  products_heading: string;
  products_subheading: string;
  products_view_all: string;
  products_view_details: string;
  products_gsm: string;
  products_client_badge: string;
  products_commission_similar: string;

  // Catalog / Showcase Page
  catalog_badge: string;
  catalog_heading: string;
  catalog_subheading: string;
  catalog_cta_label: string;
  catalog_cta_btn: string;
  catalog_search_placeholder: string;
  catalog_results: string;
  catalog_portfolio_pieces: string;
  catalog_empty: string;
  catalog_reset: string;
  catalog_view_details: string;
  catalog_bottom_heading: string;
  catalog_bottom_sub: string;
  catalog_submit_design: string;
  catalog_workshops: string;
  catalog_filter_all: string;
  catalog_filter_boutique: string;
  catalog_filter_retail: string;
  catalog_filter_coffee: string;
  catalog_filter_bakery: string;

  // Single Showcase Item
  showcase_back: string;
  showcase_client_label: string;
  showcase_exclusivity_title: string;
  showcase_exclusivity_desc: string;
  showcase_specs_title: string;
  showcase_commission_box_title: string;
  showcase_commission_box_desc: string;
  showcase_commission_btn: string;
  showcase_desk_title: string;
  showcase_desk_sub: string;

  // Design Studio
  studio_badge: string;
  studio_heading: string;
  studio_subheading: string;
  studio_choose_type: string;
  studio_opt1_title: string;
  studio_opt1_desc: string;
  studio_opt2_title: string;
  studio_opt2_desc: string;
  studio_selected: string;
  studio_step1_title: string;
  studio_step1_desc: string;
  studio_step2_title: string;
  studio_step2_desc: string;
  studio_step3_title: string;
  studio_step3_desc: string;
  studio_step4_title: string;
  studio_step4_desc: string;
  studio_step5_title: string;
  studio_step5_desc: string;
  studio_step6_title: string;
  studio_step6_desc: string;
  studio_visualizer_title: string;
  studio_unit_cost: string;
  studio_total_cost: string;
  studio_submit_btn: string;

  // Profile & Security
  profile_title: string;
  profile_subtitle: string;
  profile_save_btn: string;
  profile_security_title: string;
  profile_security_sub: string;
  profile_current_pw: string;
  profile_new_pw: string;
  profile_confirm_pw: string;
  profile_update_pw_btn: string;

  // Help & AI Assistant
  help_title: string;
  help_subtitle: string;
  help_ai_title: string;
  help_ai_placeholder: string;
  help_ai_send: string;
  help_ai_welcome: string;

  // Academy & Classes
  academy_badge: string;
  academy_heading: string;
  academy_subheading: string;
  academy_live_title: string;
  academy_live_desc: string;
  academy_upcoming_title: string;
  academy_upcoming_sub: string;
  academy_register_btn: string;
  academy_seats_left: string;
  academy_in_person: string;
  academy_live_stream: string;
  academy_waiting_room: string;
  academy_waiting_desc: string;

  // Lightbox & Common
  lightbox_close: string;
  lightbox_full: string;
  lightbox_made_for: string;

  // Footer
  footer_tagline: string;
  footer_navigate: string;
  footer_contact: string;
  footer_rights: string;
  footer_addis: string;
}

const EN: Translations = {
  nav_portfolio: "Packaging Catalog",
  nav_design_studio: "Design Studio",
  nav_academy: "Craft Academy",
  nav_workshops: "Workshops",
  nav_help: "Help & AI",
  nav_login: "Sign In",
  nav_signup: "Register",
  nav_my_account: "My Account",
  nav_edit_profile: "Edit Profile",
  nav_sign_out: "Sign Out",
  nav_admin_console: "Admin Console",
  nav_teacher_portal: "Teacher Portal",
  nav_dashboard: "My Dashboard",
  nav_language_toggle: "EN",
  nav_call_desk: "Addis Ababa Factory Desk",
  nav_home: "Home",
  nav_portal: "Portal",

  hero_badge: "Sustainable Craft Paper Packaging · Addis Ababa",
  hero_headline: "Artisanal Kraft Packaging & Craft Academy",
  hero_subline:
    "100% biodegradable kraft shopping bags, specialty coffee pouches, and luxury boutique carriers. Commission custom batches for your brand or learn the craft.",
  hero_cta_portfolio: "Explore Catalog",
  hero_cta_design: "Open Design Studio",
  hero_trust_1: "100% Recycled",
  hero_trust_2: "Custom Branding",
  hero_trust_3: "Made in Ethiopia",
  hero_stat_1_val: "1.2M+",
  hero_stat_1_label: "Bags Manufactured",
  hero_stat_2_val: "50+",
  hero_stat_2_label: "Enterprise Clients",
  hero_stat_3_val: "100%",
  hero_stat_3_label: "Eco-Friendly Kraft",

  products_heading: "Packaging Showcase",
  products_subheading: "Custom-manufactured packaging built exclusively for Ethiopian partner brands.",
  products_view_all: "View Full Showcase",
  products_view_details: "View Showcase",
  products_gsm: "GSM Weight",
  products_client_badge: "Client Showcase",
  products_commission_similar: "Customize Similar",

  catalog_badge: "Client Showcase · Addis Ababa Factory",
  catalog_heading: "Packaging Showcase & Factory Portfolio",
  catalog_subheading:
    "Every item below was custom-produced for a specific partner brand. Browse our craftsmanship and launch the Design Studio to order your own branded batch.",
  catalog_cta_label: "Want your own custom-branded packaging?",
  catalog_cta_btn: "Start Your Design",
  catalog_search_placeholder: "Search showcase pieces...",
  catalog_results: "items",
  catalog_portfolio_pieces: "showcase pieces",
  catalog_empty: "No showcase pieces found",
  catalog_reset: "Reset Filters",
  catalog_view_details: "View Showcase",
  catalog_bottom_heading: "Commission Your Own Branded Batch",
  catalog_bottom_sub:
    "Items in this showcase carry specific client branding and are not sold off-the-shelf. Use our Design Studio to customize dimensions, paper weight, and your own logo.",
  catalog_submit_design: "Open Design Studio",
  catalog_workshops: "Explore Workshops",
  catalog_filter_all: "All Showcases",
  catalog_filter_boutique: "Boutique & Fashion",
  catalog_filter_retail: "Retail & Apparel",
  catalog_filter_coffee: "Specialty Coffee",
  catalog_filter_bakery: "Bakery & Food",

  showcase_back: "Back to Packaging Showcase",
  showcase_client_label: "Custom-Built For",
  showcase_exclusivity_title: "Client Showcase Piece (Not Sold Off-The-Shelf)",
  showcase_exclusivity_desc:
    "This packaging was manufactured exclusively for a specific client with their brand name and logo. To protect brand exclusivity, it cannot be ordered as-is—instead, customize a similar batch with your own branding in our Design Studio.",
  showcase_specs_title: "Technical Structural Specifications",
  showcase_commission_box_title: "Commission Your Brand's Custom Batch",
  showcase_commission_box_desc:
    "Want this packaging structure with your company logo, colors, and tailored dimensions? Configure it in our Design Studio and get an engineering-reviewed quote.",
  showcase_commission_btn: "Customize This Structure →",
  showcase_desk_title: "Addis Ababa Plant Engineering Desk",
  showcase_desk_sub: "Bole Sub-City Industrial Zone • Direct Phone & WhatsApp",

  studio_badge: "Interactive Packaging Studio",
  studio_heading: "Custom Packaging Design Studio",
  studio_subheading:
    "Choose your packaging type, quantity, dimensions, paper weight, handle style, and finishes. Our factory engineers review your brief and send a quote.",
  studio_choose_type: "Choose your packaging",
  studio_opt1_title: "Option 1: Configure Online",
  studio_opt1_desc: "Customize dimensions, paper color, weight, handles, and finishes directly in your browser with live preview.",
  studio_opt2_title: "Option 2: Upload Ready Artwork & CAD",
  studio_opt2_desc: "Already have a vector dieline or print-ready artwork? Upload .AI, .PDF, .EPS, or .PNG for factory review.",
  studio_selected: "Selected",
  studio_step1_title: "Step 1: Brand Name & Batch Title",
  studio_step1_desc: "Give your custom packaging batch a clear title for our production line.",
  studio_step2_title: "Step 2: Packaging Size & Dimensions",
  studio_step2_desc: "Select an industry standard size or enter custom dimensions.",
  studio_step3_title: "Step 3: Paper Weight & Thickness (GSM)",
  studio_step3_desc: "Higher GSM provides greater rigidity and carrying strength.",
  studio_step4_title: "Step 4: Kraft Paper Color",
  studio_step4_desc: "Natural brown kraft, bleached white, or specialty dyed stock.",
  studio_step5_title: "Step 5: Handle Style & Construction",
  studio_step5_desc: "Choose how customers carry your bag.",
  studio_step6_title: "Step 6: Printing & Foil Finishes",
  studio_step6_desc: "Elevate your brand with eco soy ink or metallic foil stamping.",
  studio_visualizer_title: "Live Packaging Preview",
  studio_unit_cost: "Est. Unit Cost:",
  studio_total_cost: "Estimated Total:",
  studio_submit_btn: "Submit Design Brief & Request Quote",

  profile_title: "Your Profile",
  profile_subtitle: "Manage your personal contact details, photo, and account security.",
  profile_save_btn: "Save Profile Details",
  profile_security_title: "Security & Password",
  profile_security_sub: "Update your account password. Use at least 8 characters.",
  profile_current_pw: "Current Password",
  profile_new_pw: "New Password",
  profile_confirm_pw: "Confirm New Password",
  profile_update_pw_btn: "Update Password",

  help_title: "Help Center & Guide",
  help_subtitle: "Everything new customers need to design, order, and track custom packaging.",
  help_ai_title: "Arenguade AI Assistant",
  help_ai_placeholder: "Ask how to use the Design Studio, track an order, or change password...",
  help_ai_send: "Ask",
  help_ai_welcome:
    "Selam! I am your Arenguade Packaging Assistant. Ask me anything about browsing the showcase catalog, creating a custom design, tracking your order, or managing your account.",

  academy_badge: "Arenguade Craft Academy",
  academy_heading: "Vocational Craft Academy & Guild",
  academy_subheading:
    "Learn sustainable paper packaging, luxury box making, and flexographic printing from master Ethiopian artisans in Addis Ababa.",
  academy_live_title: "Interactive Live Masterclasses",
  academy_live_desc:
    "Real-time classroom streaming via LiveKit WebRTC. Ask questions live, interact with instructors, and earn your digital certificate.",
  academy_upcoming_title: "Upcoming Workshops & Classes",
  academy_upcoming_sub: "Join our hands-on packaging and artisan print sessions",
  academy_register_btn: "Register Now",
  academy_seats_left: "seats left",
  academy_in_person: "In-Person Studio",
  academy_live_stream: "Live Online Stream",
  academy_waiting_room: "Waiting for Instructor to Start Live Stream",
  academy_waiting_desc: "The classroom will open automatically as soon as your instructor goes live...",

  lightbox_close: "Close",
  lightbox_full: "Full Specifications",
  lightbox_made_for: "Made Exclusively For",

  footer_tagline: "Sustainable craft paper packaging, proudly manufactured in Addis Ababa, Ethiopia.",
  footer_navigate: "Navigation",
  footer_contact: "Factory Contact",
  footer_rights: "All rights reserved.",
  footer_addis: "Addis Ababa, Ethiopia",
};

const AM: Translations = {
  nav_portfolio: "የማሸጊያ ካታሎግ",
  nav_design_studio: "ዲዛይን ስቱዲዮ",
  nav_academy: "የዕደ ጥበብ አካዳሚ",
  nav_workshops: "ስልጠናዎች",
  nav_help: "እገዛ እና AI",
  nav_login: "ይግቡ",
  nav_signup: "ይመዝገቡ",
  nav_my_account: "መለያዬ",
  nav_edit_profile: "መገለጫ አስተካክል",
  nav_sign_out: "ውጣ",
  nav_admin_console: "የአስተዳዳሪ ፓነል",
  nav_teacher_portal: "የመምህር ፖርታል",
  nav_dashboard: "ዳሽቦርዴ",
  nav_language_toggle: "አማ",
  nav_call_desk: "የአዲስ አበባ ፋብሪካ ዴስክ",
  nav_home: "መነሻ",
  nav_portal: "መለያ",

  hero_badge: "ዘላቂ የዕደ ጥበብ ወረቀት ማሸጊያ · አዲስ አበባ",
  hero_headline: "የክራፍት ወረቀት ማሸጊያ እና የዕደ ጥበብ አካዳሚ",
  hero_subline:
    "100% ተፈጥሯዊ የክራፍት ቦርሳዎች፣ የቡና ማሸጊያዎች እና የቡቲክ ቦርሳዎች። ለድርጅትዎ በልዩ ትዕዛዝ ያሰሩ ወይም የዕደ ጥበቡን ይማሩ።",
  hero_cta_portfolio: "ካታሎግ ይመልከቱ",
  hero_cta_design: "ዲዛይን ስቱዲዮ ይክፈቱ",
  hero_trust_1: "100% ዳግም ጥቅም ላይ የዋለ",
  hero_trust_2: "ብጁ የብራንድ ማተሚያ",
  hero_trust_3: "በኢትዮጵያ የተሰራ",
  hero_stat_1_val: "1.2ሚ+",
  hero_stat_1_label: "የተመረቱ ቦርሳዎች",
  hero_stat_2_val: "50+",
  hero_stat_2_label: "የድርጅት ደንበኞች",
  hero_stat_3_val: "100%",
  hero_stat_3_label: "ኤኮ-ምቹ ክራፍት",

  products_heading: "የማሸጊያ ሾውኬዝ",
  products_subheading: "ለኢትዮጵያ ብራንዶች በልዩ ትዕዛዝ የተሰሩ ማሸጊያዎች።",
  products_view_all: "ሙሉ ሾውኬዝ ይመልከቱ",
  products_view_details: "ዝርዝር ይመልከቱ",
  products_gsm: "ክብደት (GSM)",
  products_client_badge: "የደንበኛ ሾውኬዝ",
  products_commission_similar: "ተመሳሳይ ይዘዙ",

  catalog_badge: "የደንበኛ ሾውኬዝ · አዲስ አበባ ፋብሪካ",
  catalog_heading: "የማሸጊያ ካታሎግ እና የፋብሪካ ሾውኬዝ",
  catalog_subheading:
    "ከዚህ በታች የሚታዩት ምርቶች ለተወሰኑ ድርጅቶች በስማቸው የተሰሩ የማሳያ ናሙናዎች ናቸው። የራስዎን ብጁ ማሸጊያ ለማዘዝ ወደ ዲዛይን ስቱዲዮ ይሂዱ።",
  catalog_cta_label: "የራስዎን ብጁ ማሸጊያ በብራንድዎ ያመርቱ",
  catalog_cta_btn: "ዲዛይንዎን ይጀምሩ",
  catalog_search_placeholder: "በሾውኬዝ ውስጥ ይፈልጉ...",
  catalog_results: "ዕቃዎች",
  catalog_portfolio_pieces: "የማሳያ ዕቃዎች",
  catalog_empty: "ምንም የማሸጊያ ዕቃ አልተገኘም",
  catalog_reset: "ማጣሪያውን አጽዳ",
  catalog_view_details: "ሾውኬዝ ይመልከቱ",
  catalog_bottom_heading: "የራስዎን ብጁ ማሸጊያ ያግኙ",
  catalog_bottom_sub:
    "እነዚህ ምርቶች ለተወሰኑ ደንበኞች በስማቸው የተሰሩ ስለሆኑ በቀጥታ አይሸጡም። በዲዛይን ስቱዲዮ ውስጥ የራስዎን ሎጎ እና መጠን በመምረጥ ማዘዝ ይችላሉ።",
  catalog_submit_design: "ዲዛይን ስቱዲዮ ይክፈቱ",
  catalog_workshops: "ስልጠናዎችን ያስሱ",
  catalog_filter_all: "ሁሉም ሾውኬዞች",
  catalog_filter_boutique: "ቡቲክ እና ፋሽን",
  catalog_filter_retail: "የሱቅ እና አልባሳት",
  catalog_filter_coffee: "ልዩ የቡና ማሸጊያ",
  catalog_filter_bakery: "ኬክ እና ምግብ ማሸጊያ",

  showcase_back: "ወደ ማሸጊያ ሾውኬዝ ተመለስ",
  showcase_client_label: "የተመረተው ለ",
  showcase_exclusivity_title: "የደንበኛ ማሸጊያ ሾውኬዝ (ለቀጥታ ሽያጭ የቀረበ አይደለም)",
  showcase_exclusivity_desc:
    "ይህ ማሸጊያ ለተወሰነ የኢትዮጵያ ደንበኛ በልዩ ትዕዛዝ የተመረተ ነው። የደንበኛውን ብራንድ ለመጠበቅ በቀጥታ አይሸጥም፤ ይልቁንም ይህንን መዋቅር በራስዎ ሎጎ እና መጠን በዲዛይን ስቱዲዮ ማዘዝ ይችላሉ።",
  showcase_specs_title: "የቴክኒክ መዋቅር ዝርዝሮች",
  showcase_commission_box_title: "የራስዎን ብጁ ባች በብራንድዎ ያመርቱ",
  showcase_commission_box_desc:
    "ይህንን ተመሳሳይ ጥራት እና መጠን በራስዎ ሎጎ እና ቀለሞች ማምረት ይፈልጋሉ? በዲዛይን ስቱዲዮአችን ውስጥ ይቅረጹት እና የዋጋ ግምት ያግኙ።",
  showcase_commission_btn: "ይህንን ዲዛይን በራስዎ ሎጎ ይዘዙ →",
  showcase_desk_title: "የአዲስ አበባ ፋብሪካ ኢንጂነሪንግ ዴስክ",
  showcase_desk_sub: "ቦሌ ክፍለ ከተማ፣ የኢንዱስትሪ ዞን • ቀጥታ የስልክ እና የዋትስአፕ ጥሪ",

  studio_badge: "ኢንተራክቲቭ የማሸጊያ ስቱዲዮ",
  studio_heading: "ብጁ የማሸጊያ ዲዛይን ስቱዲዮ",
  studio_subheading:
    "የማሸጊያ አይነት፣ ብዛት፣ መጠን፣ የወረቀት ክብደት፣ የእጅ መያዣ እና የማተሚያ ፊኒሾችን ይምረጡ። መሃንዲሶቻችን ትዕዛዝዎን ገምግመው ዋጋ ይልኩልዎታል።",
  studio_choose_type: "የማሸጊያ አይነት ይምረጡ",
  studio_opt1_title: "አማራጭ 1፡ በኦንላይን ይቅረጹ",
  studio_opt1_desc: "መጠን፣ የወረቀት ቀለም፣ ክብደት እና የእጅ መያዣ በመምረጥ በቀጥታ እዚሁ ይቅረጹ።",
  studio_opt2_title: "አማራጭ 2፡ የተዘጋጀ አርትዎርክ ይጫኑ",
  studio_opt2_desc: "የተዘጋጀ ሎጎ ወይም ዳይላይን (.AI, .PDF, .EPS, .PNG) ካለዎት ለፋብሪካ ግምገማ ይጫኑ።",
  studio_selected: "የተመረጠ",
  studio_step1_title: "ደረጃ 1፡ የብራንድ ስም እና የትዕዛዝ ርዕስ",
  studio_step1_desc: "ለፋብሪካ መስመራችን የትዕዛዝዎን ስም ያስገቡ።",
  studio_step2_title: "ደረጃ 2፡ የቦርሳ ቅርጽ እና መጠኖች",
  studio_step2_desc: "ከተለመዱ መጠኖች ይምረጡ ወይም የራስዎን መጠን ያስገቡ።",
  studio_step3_title: "ደረጃ 3፡ የወረቀት ክብደት (GSM)",
  studio_step3_desc: "ከፍ ያለ GSM ጠንካራ እና ዘላቂ ጥንካሬ ይሰጣል።",
  studio_step4_title: "ደረጃ 4፡ የክራፍት ወረቀት ቀለም",
  studio_step4_desc: "ተፈጥሯዊ ቡናማ ክራፍት ወይም ንጹህ ነጭ ወረቀት።",
  studio_step5_title: "ደረጃ 5፡ የእጅ መያዣ አሰራር",
  studio_step5_desc: "ደንበኞች ቦርሳዎን እንዴት እንደሚይዙ ይምረጡ።",
  studio_step6_title: "ደረጃ 6፡ የብራንድ ማተሚያ እና ማስዋቢያ",
  studio_step6_desc: "በአኩሪ አተር ቀለም ወይም በወርቅ ፎይል ማህተም ቦርሳዎን ያሳምሩ።",
  studio_visualizer_title: "የቀጥታ ማሸጊያ እይታ",
  studio_unit_cost: "የአንዱ ግምት ዋጋ፡",
  studio_total_cost: "አጠቃላይ ግምት ዋጋ፡",
  studio_submit_btn: "ዲዛይን ያስገቡ እና ዋጋ ይጠይቁ",

  profile_title: "የእርስዎ መገለጫ",
  profile_subtitle: "የግል መረጃዎን፣ ፎቶዎን እና የይለፍ ቃልዎን ያስተካክሉ።",
  profile_save_btn: "መገለጫ አስቀምጥ",
  profile_security_title: "ደህንነት እና የይለፍ ቃል",
  profile_security_sub: "የመለያዎን የይለፍ ቃል ይቀይሩ። ቢያንስ 8 ፊደላትን ይጠቀሙ።",
  profile_current_pw: "የአሁኑ የይለፍ ቃል",
  profile_new_pw: "አዲስ የይለፍ ቃል",
  profile_confirm_pw: "አዲሱን የይለፍ ቃል ያረጋግጡ",
  profile_update_pw_btn: "የይለፍ ቃል ቀይር",

  help_title: "የእገዛ ማዕከል እና መመሪያ",
  help_subtitle: "አዲስ ደንበኞች ዲዛይን ለማሰራት፣ ለማዘዝ እና ትዕዛዝን ለመከታተል የሚፈልጉት ሁሉ።",
  help_ai_title: "የአረንጓዴ AI ረዳት",
  help_ai_placeholder: "ዲዛይን ስቱዲዮን እንዴት ልጠቀም? ትዕዛዜን እንዴት ልከታተል?...",
  help_ai_send: "ጠይቅ",
  help_ai_welcome:
    "ሰላም! እኔ የአረንጓዴ ማሸጊያ AI ረዳት ነኝ። ስለ ካታሎጉ፣ ብጁ ዲዛይን ስለመስራት፣ ትዕዛዝ ስለመከታተል ወይም ስለ መለያዎ ማንኛውንም ጥያቄ ይጠይቁኝ።",

  academy_badge: "አረንጓዴ የዕደ ጥበብ አካዳሚ",
  academy_heading: "የሙያ ዕደ ጥበብ አካዳሚ እና ማህበር",
  academy_subheading:
    "የዘላቂ ወረቀት ማሸጊያ፣ የሳጥን አሰራር እና የማተሚያ ጥበብን በአዲስ አበባ ከባለሙያዎች ይማሩ።",
  academy_live_title: "በቀጥታ ስርጭት የሚሰጡ ማስተርክላሶች",
  academy_live_desc:
    "በLiveKit WebRTC የሚሰራ የቀጥታ ቪዲዮ ክፍል። በቀጥታ ጥያቄ ይጠይቁ እና ዲጂታል ሰርተፍኬት ይቀበሉ።",
  academy_upcoming_title: "ለመመዝገብ የተዘጋጁ መጪ ስልጠናዎች",
  academy_upcoming_sub: "በተግባራዊ የማሸጊያ እና የዕደ ጥበብ ስልጠናዎቻችን ላይ ይሳተፉ",
  academy_register_btn: "ይመዝገቡ",
  academy_seats_left: "ክፍት ቦታዎች",
  academy_in_person: "በስቱዲዮ በአካል",
  academy_live_stream: "በቀጥታ ኦንላይን ስርጭት",
  academy_waiting_room: "መምህሩ የቀጥታ ስርጭት እስኪጀምሩ በመጠበቅ ላይ",
  academy_waiting_desc: "መምህሩ ስርጭቱን ሲከፍቱ የክፍሉ በር በራሱ ይከፈታል...",

  lightbox_close: "ዝጋ",
  lightbox_full: "ሙሉ ዝርዝር",
  lightbox_made_for: "የተሰራው ለ",

  footer_tagline: "ዘላቂ የዕደ ጥበብ ወረቀት ማሸጊያ፣ በኩራት በአዲስ አበባ፣ ኢትዮጵያ የተመረተ።",
  footer_navigate: "አሰሳ",
  footer_contact: "የመገኛ አድራሻ",
  footer_rights: "መብቱ በህግ የተጠበቀ ነው።",
  footer_addis: "አዲስ አበባ፣ ኢትዮጵያ",
};

const OM: Translations = {
  nav_portfolio: "Kaataaloogii Paakeejingii",
  nav_design_studio: "Istudiyoo Dizaayinii",
  nav_academy: "Akaadaamii Ogummaa",
  nav_workshops: "Leenjiiwwan",
  nav_help: "Gargaarsa & AI",
  nav_login: "Seeni",
  nav_signup: "Galmaa'i",
  nav_my_account: "Herrega Koo",
  nav_edit_profile: "Piroofaayilii Gulaali",
  nav_sign_out: "Ba'i",
  nav_admin_console: "Bulchiinsa Admin",
  nav_teacher_portal: "Poortaalii Barsiisaa",
  nav_dashboard: "Daashboordii Koo",
  nav_language_toggle: "OM",
  nav_call_desk: "Waajjira Warshaa Finfinnee",
  nav_home: "Mana",
  nav_portal: "Poortaalii",

  hero_badge: "Paakeejingii Waraqaa Itti Fufiinsa Qabu · Finfinnee",
  hero_headline: "Paakeejingii Kraftii fi Akaadaamii Ogummaa",
  hero_subline:
    "Boorsaa waraqaa 100% uumamaaf mijatu, paakeejingii bunaa fi boorsaa suuqii. Dhaabbata keessaniif ajaja addaa hojjechiisaa ykn ogummaa baradhaa.",
  hero_cta_portfolio: "Kaataaloogii Ilaali",
  hero_cta_design: "Istudiyoo Dizaayinii Bani",
  hero_trust_1: "100% Irra Deebi'amee Kan Hojjetame",
  hero_trust_2: "Maxxansa Maqaa Dhaabbataa",
  hero_trust_3: "Itoophiyaa Keessatti Kan Hojjetame",
  hero_stat_1_val: "1.2M+",
  hero_stat_1_label: "Boorsaawwan Oomishaman",
  hero_stat_2_val: "50+",
  hero_stat_2_label: "Maamiltoota Dhaabbilee",
  hero_stat_3_val: "100%",
  hero_stat_3_label: "Kraftii Uumamaaf Mijatu",

  products_heading: "Agarsiisa Paakeejingii",
  products_subheading: "Paakeejingii addatti dhaabbilee Itoophiyaatiif maqaa isaaniitiin oomishame.",
  products_view_all: "Agarsiisa Guutuu Ilaali",
  products_view_details: "Agarsiisa Ilaali",
  products_gsm: "Ulfaatina (GSM)",
  products_client_badge: "Agarsiisa Maamilaa",
  products_commission_similar: "Kan Fakkaatu Ajaji",

  catalog_badge: "Agarsiisa Maamilaa · Warshaa Finfinnee",
  catalog_heading: "Kaataaloogii Paakeejingii fi Agarsiisa Warshaa",
  catalog_subheading:
    "Oomishaaleen armaan gadii dhaabbilee adda addaatiif maqaa isaaniitiin kan hojjetaman agarsiisa qofaaf dha. Paakeejingii mataa keessanii ajajuuf Istudiyoo Dizaayinii fayyadamaa.",
  catalog_cta_label: "Paakeejingii maqaa keessaniin hojjechiisuu barbaadduu?",
  catalog_cta_btn: "Dizaayinii Keessan Jalqabaa",
  catalog_search_placeholder: "Agarsiisa keessaa barbaadi...",
  catalog_results: "meeshaalee",
  catalog_portfolio_pieces: "agarsiisota",
  catalog_empty: "Meeshaan agarsiisaa hin argamne",
  catalog_reset: "Calaltuu Haqi",
  catalog_view_details: "Agarsiisa Ilaali",
  catalog_bottom_heading: "Paakeejingii Maqaa Keessaniin Hojjechiisaa",
  catalog_bottom_sub:
    "Meeshaaleen agarsiisa kana keessaa maqaa maamiltoota biroo waan qabaniif kallattiin hin gurguraman. Istudiyoo Dizaayinii keessatti loogoo fi safartuu keessan galchuun ajajachuu dandeessu.",
  catalog_submit_design: "Istudiyoo Dizaayinii Bani",
  catalog_workshops: "Leenjiiwwan Ilaali",
  catalog_filter_all: "Agarsiisa Hunda",
  catalog_filter_boutique: "Buutikii fi Faashinii",
  catalog_filter_retail: "Suuqii fi Uffata",
  catalog_filter_coffee: "Buna Addaa",
  catalog_filter_bakery: "Daabboo fi Nyaata",

  showcase_back: "Gara Agarsiisa Paakeejingiitti Deebi'i",
  showcase_client_label: "Kan Hojjetameef",
  showcase_exclusivity_title: "Agarsiisa Maamilaa (Kallattiin Hin Gurguramu)",
  showcase_exclusivity_desc:
    "Paakeejingiin kun maamilaa addaatiif maqaa fi loogoo isaaniitiin hojjetame. Mirga maamilaa eeguuf kallattiin hin gurguramu; garuu Istudiyoo Dizaayinii keessatti loogoo fi safartuu keessaniin kan fakkaatu hojjechiisuu dandeessu.",
  showcase_specs_title: "Ibsa Teeknikaa fi Caasaa",
  showcase_commission_box_title: "Ajaja Addaa Maqaa Keessaniin Hojjechiisaa",
  showcase_commission_box_desc:
    "Qulqullinaa fi caasaa kana loogoo fi halluu dhaabbata keessaniin oomishisiisuu barbaadduu? Istudiyoo Dizaayinii keessatti qopheessaa tilmaama gatii argadhaa.",
  showcase_commission_btn: "Caasaa Kana Maqaa Keessaniin Ajajaa →",
  showcase_desk_title: "Waajjira Injiinaringii Warshaa Finfinnee",
  showcase_desk_sub: "Kutaa Magaalaa Boolee, Zoonii Industirii • Bilbila fi WhatsApp Kallattii",

  studio_badge: "Istudiyoo Paakeejingii Interaaktiivii",
  studio_heading: "Istudiyoo Dizaayinii Paakeejingii",
  studio_subheading:
    "Gosa paakeejingii, baay'ina, safartuu, ulfaatina waraqaa, qabannaa fi maxxansa filadhaa. Injiinaroonni keenya ergaa keessan ilaalanii gatii isiniif ergu.",
  studio_choose_type: "Gosa paakeejingii filadhaa",
  studio_opt1_title: "Filannoo 1: Toora Interneetii Irratti Qopheessi",
  studio_opt1_desc: "Safartuu, halluu waraqaa, ulfaatinaa fi qabannaa kallattiin browser keessan irratti qopheessaa.",
  studio_opt2_title: "Filannoo 2: Faayilii Dizaayinii Qophaa'e Olkaa'i",
  studio_opt2_desc: "Faayilii .AI, .PDF, .EPS ykn .PNG qophaa'e yoo qabaattan warshaa akka ilaaluuf olkaa'aa.",
  studio_selected: "Kan Filatame",
  studio_step1_title: "Tarkaanfii 1: Maqaa Dhaabbataa fi Mata Duree Ajajaa",
  studio_step1_desc: "Ajaja keessaniif maqaa ifa ta'e kennaa.",
  studio_step2_title: "Tarkaanfii 2: Boca fi Safartuu Paakeejingii",
  studio_step2_desc: "Safartuuwwan baramoo filadhaa ykn safartuu mataa keessanii galchaa.",
  studio_step3_title: "Tarkaanfii 3: Ulfaatina Waraqaa (GSM)",
  studio_step3_desc: "GSM ol'aanaan jabinaa fi dandeettii baachuu dabala.",
  studio_step4_title: "Tarkaanfii 4: Halluu Waraqaa Kraftii",
  studio_step4_desc: "Kraftii magaalaa uumamaa ykn waraqaa adii qulqulluu.",
  studio_step5_title: "Tarkaanfii 5: Gosa Qabannaa (Handle)",
  studio_step5_desc: "Akkaataa maamiltoonni boorsaa itti qabatan filadhaa.",
  studio_step6_title: "Tarkaanfii 6: Maxxansa fi Miidhagina",
  studio_step6_desc: "Qalama soy uumamaatiin ykn fooyilii warqeetiin boorsaa keessan miidhagsaa.",
  studio_visualizer_title: "Mul'ata Paakeejingii Kallattii",
  studio_unit_cost: "Tilmaama Gatii Tokkoo:",
  studio_total_cost: "Tilmaama Gatii Waliigalaa:",
  studio_submit_btn: "Dizaayinii Ergi & Gatii Gaafadhu",

  profile_title: "Piroofaayilii Keessan",
  profile_subtitle: "Odeeffannoo dhuunfaa, suuraa fi nageenya herrega keessanii bulchaa.",
  profile_save_btn: "Jijjiirama Olkaa'i",
  profile_security_title: "Nageenya fi Jecha Darbii",
  profile_security_sub: "Jecha darbii herrega keessanii jijjiiraa. Yoo xiqqaate qubee 8 fayyadamaa.",
  profile_current_pw: "Jecha Darbii Ammaa",
  profile_new_pw: "Jecha Darbii Haaraa",
  profile_confirm_pw: "Jecha Darbii Haaraa Mirkaneessi",
  profile_update_pw_btn: "Jecha Darbii Jijjiiri",

  help_title: "Giddugala Gargaarsaa fi Qajeelfama",
  help_subtitle: "Maamiltoonni haaraan dizaayinii hojjechuu, ajajuu fi hordofuuf waan barbaachisu hunda.",
  help_ai_title: "Gargaaraa AI Arenguade",
  help_ai_placeholder: "Istudiyoo Dizaayinii akkamittan fayyadama? Ajaja koo akkamittan hordofa?...",
  help_ai_send: "Gaafadhu",
  help_ai_welcome:
    "Akkam! Ani Gargaaraa AI Paakeejingii Arenguade dha. Waa'ee kaataaloogii agarsiisaa, dizaayinii haaraa hojjechuu, ajaja hordofuu ykn herrega keessanii waan barbaaddan na gaafadhaa.",

  academy_badge: "Akaadaamii Ogummaa Arenguade",
  academy_heading: "Akaadaamii Ogummaa fi Waldaa",
  academy_subheading:
    "Paakeejingii waraqaa, hojii saanduqaa fi maxxansa Finfinnee keessatti ogeeyyii gameeyyii irraa baradhaa.",
  academy_live_title: "Leenjiiwwan Kallattii Toora Interneetii",
  academy_live_desc:
    "Kallattiin LiveKit WebRTC tiin kan kennamu. Gaaffii gaafadhaa, barsiisaa waliin haasa'aa, waraqaa ragaa fudhadhaa.",
  academy_upcoming_title: "Leenjiiwwan Dhihoo Keessatti Dhufan",
  academy_upcoming_sub: "Leenjiiwwan hojii harkaa paakeejingii keenya irratti hirmaadhaa",
  academy_register_btn: "Amma Galmaa'i",
  academy_seats_left: "bakki duwwaan hafe",
  academy_in_person: "Istudiyoo Keessatti Qaamaan",
  academy_live_stream: "Tamsaasa Kallattii Toora Interneetii",
  academy_waiting_room: "Barsiisaan Tamsaasa Kallattii Akka Jalqaban Eegaa Jira",
  academy_waiting_desc: "Akkuma barsiisaan tamsaasa eegaleen kutichi ofumaan banama...",

  lightbox_close: "Cufi",
  lightbox_full: "Ibsa Guutuu",
  lightbox_made_for: "Addatti Kan Hojjetameef",

  footer_tagline: "Paakeejingii waraqaa itti fufiinsa qabu, Finfinnee, Itoophiyaa keessatti kan oomishame.",
  footer_navigate: "Qajeelfama",
  footer_contact: "Quunnamtii Warshaa",
  footer_rights: "Mirgi hundi seeraan kan eegamedha.",
  footer_addis: "Finfinnee, Itoophiyaa",
};

const TRANSLATIONS: Record<Language, Translations> = { en: EN, am: AM, om: OM };

interface LanguageContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  t: Translations;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "en",
  setLang: () => {},
  t: EN,
  toggleLang: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY) as Language | null;
      if (saved === "en" || saved === "am" || saved === "om") {
        document.documentElement.lang = saved;
        queueMicrotask(() => setLangState(saved));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setLang = useCallback((l: Language) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, l);
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = l;
    }
  }, []);

  const toggleLang = useCallback(() => {
    const next: Language = lang === "en" ? "am" : lang === "am" ? "om" : "en";
    setLang(next);
  }, [lang, setLang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: TRANSLATIONS[lang], toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
