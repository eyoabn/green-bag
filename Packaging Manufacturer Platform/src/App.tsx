import { useEffect, useMemo, useState, type ReactNode } from "react";

type Route = "home" | "products" | "design" | "checkout" | "dashboard" | "admin";
type ProductType = "box" | "safety" | "bag";

const routePaths: Record<Route, string> = {
  home: "/",
  products: "/products",
  design: "/design-submission",
  checkout: "/checkout",
  dashboard: "/dashboard",
  admin: "/admin",
};

const navItems: { label: string; route: Route }[] = [
  { label: "Products", route: "products" },
  { label: "Design Studio", route: "design" },
  { label: "Craft Academy", route: "home" },
  { label: "Our Factory", route: "home" },
];

const products = [
  {
    id: "box" as ProductType,
    kicker: "01 / Corrugated",
    title: "Corrugated Boxes",
    short: "Built to carry more.",
    description: "E-commerce mailers, shipping cartons and multi-wall protection engineered to fit.",
    specs: ["E / B / C / BC flute", "Flexo or offset print", "MOQ 250 units"],
    price: "From 38 ETB",
    color: "#d9b17c",
  },
  {
    id: "safety" as ProductType,
    kicker: "02 / Medical grade",
    title: "Sharps Safety Boxes",
    short: "Safety, without compromise.",
    description: "Puncture-resistant disposal containers for hospitals, clinics and mobile health teams.",
    specs: ["2.5L / 5L / 10L / 20L", "Tamper-lock lid", "Regulatory warning print"],
    price: "From 62 ETB",
    color: "#d87b5d",
  },
  {
    id: "bag" as ProductType,
    kicker: "03 / Retail & events",
    title: "Paper Bags",
    short: "A better first impression.",
    description: "Premium boutique and conference bags crafted for tactile, memorable brand moments.",
    specs: ["160–300 GSM", "3 handle options", "Foil & matte finishes"],
    price: "From 29 ETB",
    color: "#b9c4a7",
  },
];

const iconPaths: Record<string, ReactNode> = {
  arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  menu: <><path d="M4 7h16"/><path d="M4 17h16"/></>,
  close: <><path d="m6 6 12 12"/><path d="m18 6-12 12"/></>,
  cart: <><circle cx="9" cy="20" r="1"/><circle cx="19" cy="20" r="1"/><path d="M3 4h2l2.5 11h10l2-7H7"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  leaf: <><path d="M11 20A7 7 0 0 1 9.8 6.1C15 2 21 3 21 3s1 6-3.2 11.2A7 7 0 0 1 11 20Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6.94C9.85 12.7 13.15 12 17 12"/></>,
  factory: <><path d="M3 21V9l6 3V9l6 3V4h6v17Z"/><path d="M7 21v-3h3v3"/><path d="M16 8h5"/></>,
  shield: <path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3Z"/>,
  box: <><path d="m21 8-9-5-9 5 9 5 9-5Z"/><path d="m3 8 9 5v9"/><path d="m21 8-9 5"/><path d="m21 8v8l-9 6-9-6V8"/></>,
  upload: <><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  ruler: <><path d="m3 17 14-14 4 4L7 21l-4-4Z"/><path d="m14 6 4 4"/><path d="m11 9 2 2"/><path d="m8 12 2 2"/></>,
  lock: <><rect width="16" height="12" x="4" y="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>,
  search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></>,
};

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}

function Button({ children, variant = "primary", onClick, type = "button" }: { children: ReactNode; variant?: "primary" | "light" | "ghost"; onClick?: () => void; type?: "button" | "submit" }) {
  return <button type={type} className={`button button-${variant}`} onClick={onClick}>{children}<Icon name="arrow" size={18}/></button>;
}

function PackagingVisual({ type, compact = false }: { type: ProductType; compact?: boolean }) {
  return (
    <div className={`packaging-visual visual-${type} ${compact ? "compact" : ""}`} aria-label={`${type} packaging illustration`}>
      {type === "box" && <><div className="box-top"/><div className="box-front"><span>GREEN</span><small>PACKAGING</small></div><div className="box-side"/></>}
      {type === "safety" && <><div className="safety-lid"/><div className="safety-body"><div className="bio-mark"><Icon name="shield" size={22}/></div><b>SHARPS</b><small>SAFETY BOX</small></div></>}
      {type === "bag" && <><div className="bag-handle"/><div className="bag-body"><Icon name="leaf" size={28}/><span>green</span></div></>}
      <div className="visual-shadow"/>
    </div>
  );
}

function Header({ route, navigate }: { route: Route; navigate: (r: Route) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <button className="brand" onClick={() => navigate("home")} aria-label="Green Packaging Ethiopia home">
        <span className="brand-mark"><Icon name="leaf" size={23}/></span>
        <span><b>GREEN PACKAGING</b><small>ETHIOPIA</small></span>
      </button>
      <nav className={open ? "open" : ""}>
        {navItems.map((item) => <button key={item.label} className={route === item.route && item.route !== "home" ? "active" : ""} onClick={() => { navigate(item.route); setOpen(false); }}>{item.label}</button>)}
        <button className="mobile-account" onClick={() => navigate("dashboard")}>Customer dashboard</button>
      </nav>
      <div className="header-actions">
        <button className="icon-button" onClick={() => navigate("products")} aria-label="Cart"><Icon name="cart"/><span className="cart-dot">2</span></button>
        <button className="icon-button desktop-only" onClick={() => navigate("dashboard")} aria-label="Customer dashboard"><Icon name="user"/></button>
        <button className="quote-button desktop-only" onClick={() => navigate("design")}>Get a quote <Icon name="arrow" size={16}/></button>
        <button className="icon-button menu-button" onClick={() => setOpen(!open)} aria-label="Toggle navigation"><Icon name={open ? "close" : "menu"}/></button>
      </div>
    </header>
  );
}

function Hero({ navigate }: { navigate: (r: Route) => void }) {
  const [active, setActive] = useState<ProductType>("box");
  const current = products.find((p) => p.id === active)!;
  return (
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow"><span/> Made in Addis Ababa</div>
        <h1>Packaging that<br/><em>carries purpose.</em></h1>
        <p className="amharic">አረንጓዴ የወረቀት ዉጤቶች ማምረቻ</p>
        <p className="hero-intro">Sustainable, locally-made packaging engineered for Ethiopian businesses, healthcare and the brands shaping tomorrow.</p>
        <div className="hero-buttons">
          <Button onClick={() => navigate("products")}>Explore catalog</Button>
          <Button variant="light" onClick={() => navigate("design")}>Custom design studio</Button>
        </div>
        <div className="trust-row">
          <span><Icon name="leaf" size={17}/>100% biodegradable</span>
          <span><Icon name="factory" size={17}/>Addis factory</span>
          <span><Icon name="shield" size={17}/>Medical grade</span>
        </div>
      </div>
      <div className="hero-stage">
        <div className="stage-label"><span>Interactive packaging preview</span><small>Drag to rotate · 360°</small></div>
        <PackagingVisual type={active}/>
        <div className="stage-caption"><span>{current.kicker}</span><b>{current.title}</b></div>
        <div className="preview-switcher">
          {products.map((product) => <button key={product.id} className={active === product.id ? "active" : ""} onClick={() => setActive(product.id)}><PackagingVisual type={product.id} compact/><span>{product.id === "box" ? "Box" : product.id === "safety" ? "Safety box" : "Paper bag"}</span></button>)}
        </div>
      </div>
    </section>
  );
}

function ProductShowcase({ navigate }: { navigate: (r: Route) => void }) {
  return (
    <section className="section product-section">
      <div className="section-heading">
        <div><span className="eyebrow dark"><span/> What we make</span><h2>One factory.<br/><em>Three specialities.</em></h2></div>
        <p>Thoughtfully engineered, responsibly sourced and manufactured under one roof in Addis Ababa.</p>
      </div>
      <div className="product-grid">
        {products.map((product, i) => (
          <article className={`product-card card-${product.id}`} key={product.id}>
            <div className="product-card-top"><span>{product.kicker}</span><button onClick={() => navigate("design")} aria-label={`Quote ${product.title}`}><Icon name="arrow"/></button></div>
            <div className="mini-stage"><PackagingVisual type={product.id}/></div>
            <h3>{product.title}</h3>
            <p>{product.description}</p>
            <div className="spec-list">{product.specs.map((spec) => <span key={spec}><Icon name="check" size={14}/>{spec}</span>)}</div>
            <div className="card-foot"><b>{product.price}</b><button onClick={() => navigate("design")}>Instant quote <Icon name="chevron" size={16}/></button></div>
          </article>
        ))}
      </div>
    </section>
  );
}

function FeaturedGrid({ navigate }: { navigate: (r: Route) => void }) {
  return (
    <section className="section feature-section">
      <div className="section-heading inline">
        <div><span className="eyebrow dark"><span/> Featured work</span><h2>Made for brands<br/><em>that move Ethiopia.</em></h2></div>
        <Button variant="ghost" onClick={() => navigate("products")}>View all products</Button>
      </div>
      <div className="portfolio-grid">
        <article className="portfolio-main image-card"><div className="image-scrim"/><div className="portfolio-copy"><span>Client portfolio · Tomoca</span><h3>From roast to retail,<br/>thoughtfully packed.</h3><button>View case study <Icon name="arrow"/></button></div></article>
        <article className="portfolio-small kraft-card"><PackagingVisual type="box"/><span>Best seller</span><h3>E-commerce Mailer 03</h3><small>From 42 ETB · MOQ 250</small></article>
        <article className="portfolio-small terracotta-card"><PackagingVisual type="bag"/><span>New finish</span><h3>Gallery Event Bag</h3><small>From 34 ETB · MOQ 100</small></article>
      </div>
    </section>
  );
}

function Academy() {
  return (
    <section className="academy">
      <div className="academy-intro">
        <span className="eyebrow"><span/> Green craft academy</span>
        <h2>Learn the craft.<br/><em>Build a livelihood.</em></h2>
        <p>Practical training for the next generation of Ethiopian paper engineers, makers and sustainable entrepreneurs.</p>
        <div className="academy-stats"><div><b>680+</b><span>Graduates trained</span></div><div><b>72%</b><span>Started earning</span></div></div>
      </div>
      <div className="academy-tracks">
        <article><div className="track-icon"><Icon name="ruler"/></div><span>In-person · Bole studio</span><h3>Packaging Craft<br/>Intensive</h3><p>Four Saturdays of hands-on structural design, cutting, folding and finishing.</p><b>Next: 14 September</b><button>View workshop <Icon name="arrow"/></button></article>
        <article><div className="track-icon"><Icon name="phone"/></div><span>Online · LiveKit</span><h3>Brand & Packaging<br/>Masterclass</h3><p>Six live evening sessions covering brand systems, dielines and production-ready files.</p><b>Next: 23 September</b><button>View masterclass <Icon name="arrow"/></button></article>
      </div>
      <div className="schedule-board">
        <div><span>Upcoming schedule</span><button>View all dates <Icon name="arrow" size={16}/></button></div>
        {[["14 SEP", "Box Making Fundamentals", "Bole Studio · 9:00 AM"], ["23 SEP", "Brand & Packaging Systems", "Live online · 6:30 PM"], ["05 OCT", "Paper Bag Production", "Bole Studio · 9:00 AM"]].map((item) => <article key={item[0]}><b>{item[0]}</b><span>{item[1]}</span><small>{item[2]}</small><Icon name="chevron"/></article>)}
      </div>
    </section>
  );
}

function Home({ navigate }: { navigate: (r: Route) => void }) {
  return <><Hero navigate={navigate}/><ProductShowcase navigate={navigate}/><FeaturedGrid navigate={navigate}/><Academy/></>;
}

function ProductsPage({ navigate }: { navigate: (r: Route) => void }) {
  const [filter, setFilter] = useState<ProductType | "all">("all");
  const catalog = [
    { type: "box" as ProductType, title: "E-commerce Mailer", code: "CB–E03", price: "42 ETB" },
    { type: "box" as ProductType, title: "BC Heavy Duty Carton", code: "CB–H12", price: "118 ETB" },
    { type: "safety" as ProductType, title: "5L Clinical Safety Box", code: "MS–05", price: "74 ETB" },
    { type: "safety" as ProductType, title: "20L Hospital Safety Box", code: "MS–20", price: "164 ETB" },
    { type: "bag" as ProductType, title: "Boutique Cotton Handle", code: "PB–C06", price: "48 ETB" },
    { type: "bag" as ProductType, title: "Event Gift Bag", code: "PB–E04", price: "34 ETB" },
  ];
  return (
    <main className="page-shell">
      <div className="page-title"><span className="eyebrow dark"><span/> Product catalog</span><h1>Packaging, <em>made to work.</em></h1><p>Production-ready forms, custom printed and delivered from our Addis Ababa factory.</p></div>
      <div className="catalog-toolbar">
        <div className="tabs"><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All products</button>{products.map((p) => <button key={p.id} className={filter === p.id ? "active" : ""} onClick={() => setFilter(p.id)}>{p.id === "box" ? "Corrugated boxes" : p.id === "safety" ? "Safety boxes" : "Paper bags"}</button>)}</div>
        <button className="search-button"><Icon name="search"/> Search</button>
      </div>
      <div className="catalog-grid">
        {catalog.filter((item) => filter === "all" || item.type === filter).map((item) => <article key={item.code} className={`catalog-card catalog-${item.type}`}><div className="catalog-image"><span>{item.code}</span><PackagingVisual type={item.type}/></div><div className="catalog-info"><small>{products.find((p) => p.id === item.type)?.kicker}</small><h3>{item.title}</h3><div><b>From {item.price}</b><button onClick={() => navigate("checkout")} aria-label="Add to cart"><Icon name="cart"/></button></div></div></article>)}
      </div>
      <div className="catalog-cta"><div><span>Need something exact?</span><h2>Build it in our custom studio.</h2></div><Button variant="light" onClick={() => navigate("design")}>Start a custom design</Button></div>
    </main>
  );
}

function DesignStudio({ navigate }: { navigate: (r: Route) => void }) {
  const [step, setStep] = useState(1);
  const [type, setType] = useState<ProductType>("box");
  const [quantity, setQuantity] = useState("500");
  const estimate = useMemo(() => {
    const base = type === "box" ? 38 : type === "safety" ? 62 : 29;
    return (base * Number(quantity)).toLocaleString();
  }, [type, quantity]);
  return (
    <main className="studio-page">
      <div className="studio-head"><div><span className="eyebrow dark"><span/> Custom design studio</span><h1>Build packaging<br/><em>around your product.</em></h1></div><p>Configure your structure, upload artwork and get an engineering-reviewed quote within one business day.</p></div>
      <div className="stepper">{["Choose type", "Structural specs", "Artwork & quantity", "Review"].map((label, i) => <button key={label} className={step === i + 1 ? "active" : step > i + 1 ? "done" : ""} onClick={() => setStep(i + 1)}><b>{step > i + 1 ? <Icon name="check" size={15}/> : `0${i + 1}`}</b><span>{label}</span></button>)}</div>
      <div className="configurator">
        <div className="config-main">
          {step === 1 && <div className="step-panel"><span className="step-label">Step 01</span><h2>What are we making?</h2><p>Select a product family. You can fine-tune every material and finish next.</p><div className="type-options">{products.map((p) => <button className={type === p.id ? "active" : ""} onClick={() => setType(p.id)} key={p.id}><div><PackagingVisual type={p.id}/></div><b>{p.title}</b><span>{p.specs[0]}</span><i>{type === p.id && <Icon name="check" size={16}/>}</i></button>)}</div></div>}
          {step === 2 && <div className="step-panel"><span className="step-label">Step 02</span><h2>Set structural specs</h2><p>Give us the working dimensions. Our engineers will confirm the final dieline.</p><div className="form-grid"><label>Length (mm)<input defaultValue="320"/></label><label>Width (mm)<input defaultValue="240"/></label><label>Height (mm)<input defaultValue="120"/></label><label>{type === "box" ? "Flute grade" : type === "safety" ? "Capacity" : "Paper weight"}<select defaultValue={type === "box" ? "B flute" : type === "safety" ? "5L" : "220 GSM"}>{(type === "box" ? ["E flute", "B flute", "C flute", "BC flute"] : type === "safety" ? ["2.5L", "5L", "10L", "20L"] : ["160 GSM", "220 GSM", "300 GSM"]).map((v) => <option key={v}>{v}</option>)}</select></label><label>Print finish<select><option>1-color flexo</option><option>Full color offset</option><option>Foil + matte</option></select></label><label>{type === "bag" ? "Handle type" : "Closure type"}<select><option>{type === "bag" ? "Cotton handle" : "Self-locking"}</option><option>{type === "bag" ? "Ribbon handle" : "Tape seal"}</option></select></label></div></div>}
          {step === 3 && <div className="step-panel"><span className="step-label">Step 03</span><h2>Add artwork & quantity</h2><p>Upload a logo, print-ready artwork or a rough sketch. PDF, AI and SVG accepted.</p><button className="upload-zone"><span><Icon name="upload" size={25}/></span><b>Drop artwork or dieline here</b><small>Maximum file size 25 MB</small></button><div className="form-grid bottom-fields"><label>Quantity<select value={quantity} onChange={(e) => setQuantity(e.target.value)}><option value="250">250 units</option><option value="500">500 units</option><option value="1000">1,000 units</option><option value="2500">2,500 units</option></select></label><label>Turnaround<select><option>Standard · 12–15 days</option><option>Priority · 7–9 days</option></select></label></div></div>}
          {step === 4 && <div className="step-panel review-panel"><span className="step-label">Step 04</span><h2>Ready for engineering review</h2><p>We will validate material availability, structural integrity and your print file before confirming the final quote.</p><div className="review-checks"><span><Icon name="check"/>Packaging type selected</span><span><Icon name="check"/>Structural specifications complete</span><span><Icon name="check"/>Quantity and turnaround selected</span></div></div>}
          <div className="step-actions"><button disabled={step === 1} onClick={() => setStep(step - 1)}>Back</button>{step < 4 ? <Button onClick={() => setStep(step + 1)}>Continue to step {step + 1}</Button> : <Button onClick={() => navigate("dashboard")}>Submit engineering quote</Button>}</div>
        </div>
        <aside className="estimate-card">
          <span>Live estimate</span><PackagingVisual type={type}/><h3>{products.find((p) => p.id === type)?.title}</h3><div className="estimate-lines"><p><span>Quantity</span><b>{quantity} units</b></p><p><span>Production</span><b>12–15 days</b></p><p><span>Artwork review</span><b>Included</b></p></div><div className="estimate-total"><span>Estimated total</span><b>{estimate} <small>ETB</small></b><p>Excluding VAT and delivery</p></div><small className="estimate-note"><Icon name="shield" size={15}/>Final pricing is confirmed after engineering review.</small>
        </aside>
      </div>
    </main>
  );
}

function Checkout({ navigate }: { navigate: (r: Route) => void }) {
  const [method, setMethod] = useState("CBE");
  return <main className="checkout-page"><div className="checkout-head"><button onClick={() => navigate("products")}>← Continue shopping</button><h1>Secure checkout</h1><span><Icon name="lock" size={16}/> Bank transfer</span></div><div className="checkout-layout"><section><span className="step-label">Payment method</span><h2>Choose a transfer account</h2><div className="bank-options">{[["CBE", "Commercial Bank of Ethiopia"], ["Telebirr", "Mobile money transfer"], ["Awash", "Awash International Bank"]].map(([key, sub]) => <button className={method === key ? "active" : ""} onClick={() => setMethod(key)} key={key}><i>{key.slice(0, 2)}</i><span><b>{key}</b><small>{sub}</small></span><em>{method === key && <Icon name="check" size={16}/>}</em></button>)}</div><div className="transfer-details"><span>Transfer details</span><p><small>Account name</small><b>Green Packaging Ethiopia PLC</b></p><p><small>Account number</small><b>1000 2489 7362</b></p><p><small>Reference</small><b>GPE–250184</b></p></div><button className="upload-zone small"><span><Icon name="upload"/></span><b>Upload payment receipt</b><small>JPG, PNG or PDF · max 10 MB</small></button></section><aside className="order-summary"><span>Order summary</span><article><PackagingVisual type="box" compact/><div><b>E-commerce Mailer 03</b><small>320 × 240 × 120 mm · 500 units</small></div><strong>21,000 ETB</strong></article><p><span>Subtotal</span><b>21,000 ETB</b></p><p><span>VAT (15%)</span><b>3,150 ETB</b></p><p><span>Delivery · Addis</span><b>650 ETB</b></p><div><span>Total</span><b>24,800 ETB</b></div><Button onClick={() => navigate("dashboard")}>Submit payment proof</Button><small><Icon name="shield" size={15}/>Your order enters production after verification.</small></aside></div></main>;
}

function Dashboard({ admin = false }: { admin?: boolean }) {
  const stages = admin ? ["Proof received", "Finance review", "Approved", "Production released"] : ["Quote approved", "Payment verified", "In production", "Quality check", "Dispatch"];
  return <main className="dashboard-page"><aside className="dash-nav"><div className="dash-profile"><span>{admin ? "AM" : "BT"}</span><div><b>{admin ? "Admin Console" : "Buna Trading PLC"}</b><small>{admin ? "Operations team" : "Customer account"}</small></div></div>{["Overview", admin ? "Payment proofs" : "Orders & quotes", "Production", admin ? "Customers" : "Design files", "Account settings"].map((item, i) => <button className={i === 0 ? "active" : ""} key={item}><Icon name={i === 0 ? "factory" : i === 1 ? "clock" : "box"}/>{item}{admin && i === 1 && <em>6</em>}</button>)}</aside><section className="dash-content"><div className="dash-head"><div><span>{admin ? "Tuesday, 10 September" : "Welcome back, Betelhem"}</span><h1>{admin ? "Operations overview" : "Your packaging, at a glance."}</h1></div><Button>{admin ? "Create work order" : "Start new quote"}</Button></div><div className="metric-grid">{(admin ? [["18", "Open orders", "+4 today"], ["6", "Proofs to verify", "Needs action"], ["82%", "Factory capacity", "This week"]] : [["2", "Active orders", "1 in production"], ["1", "Quote awaiting", "Review by 11 Sep"], ["680", "Units delivered", "This quarter"]]).map((m) => <article key={m[1]}><span>{m[1]}</span><b>{m[0]}</b><small>{m[2]}</small></article>)}</div><div className="dash-grid"><article className="active-order"><div><span>{admin ? "Priority work order" : "Active order"}</span><button>View details <Icon name="chevron" size={15}/></button></div><h3>{admin ? "St. Paul’s Hospital · Safety Box 10L" : "E-commerce Mailer 03"}</h3><p>{admin ? "WO–250184 · 2,500 units · Medical grade" : "GPE–250184 · 500 units · Estimated 18 Sep"}</p><div className="timeline">{stages.map((stage, i) => <div className={i < (admin ? 2 : 3) ? "complete" : i === (admin ? 2 : 3) ? "current" : ""} key={stage}><i>{i < (admin ? 2 : 3) ? <Icon name="check" size={13}/> : i + 1}</i><span>{stage}</span></div>)}</div></article><article className="activity"><span>{admin ? "Verification queue" : "Recent activity"}</span>{(admin ? [["Payment proof · CBE", "Bethel Medical Supply · 84,200 ETB"], ["Artwork approval", "Kora Coffee · Mailer 03"], ["Password reset", "Mimi Events · 12 min ago"]] : [["Production started", "Mailer 03 · Today, 8:24 AM"], ["Payment verified", "Receipt CBE–0918 · Yesterday"], ["Dieline approved", "By Hana, Engineering · 08 Sep"]]).map((a, i) => <p key={a[0]}><i className={i === 0 ? "hot" : ""}><Icon name={i === 2 ? "user" : "check"} size={14}/></i><span><b>{a[0]}</b><small>{a[1]}</small></span></p>)}</article></div></section></main>;
}

function Footer({ navigate }: { navigate: (r: Route) => void }) {
  return <footer><div className="footer-brand"><div className="brand light"><span className="brand-mark"><Icon name="leaf"/></span><span><b>GREEN PACKAGING</b><small>ETHIOPIA</small></span></div><h2>Good for your product.<br/><em>Better for tomorrow.</em></h2><p>አረንጓዴ የወረቀት ዉጤቶች ማምረቻ</p></div><div className="footer-links"><div><b>Explore</b><button onClick={() => navigate("products")}>Product catalog</button><button onClick={() => navigate("design")}>Design studio</button><button>Craft academy</button></div><div><b>Visit</b><span>Bole Sub-city, Woreda 03<br/>Addis Ababa, Ethiopia</span><span>Mon–Sat · 8:30–17:30</span></div><div><b>Contact</b><a href="tel:+251911234567">+251 911 234 567</a><a href="mailto:hello@greenpack.et">hello@greenpack.et</a></div></div><div className="footer-bottom"><span>© 2025 Green Packaging Ethiopia PLC</span><span>Built locally · FSC-conscious materials</span></div></footer>;
}

export default function App() {
  const pathToRoute = (): Route => {
    const path = window.location.pathname;
    return (Object.keys(routePaths) as Route[]).find((key) => routePaths[key] === path) || (path.startsWith("/admin") ? "admin" : "home");
  };
  const [route, setRoute] = useState<Route>(pathToRoute);
  useEffect(() => {
    const handler = () => setRoute(pathToRoute());
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);
  const navigate = (next: Route) => {
    window.history.pushState({}, "", routePaths[next]);
    setRoute(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return <div className="app"><Header route={route} navigate={navigate}/>{route === "home" && <Home navigate={navigate}/>} {route === "products" && <ProductsPage navigate={navigate}/>} {route === "design" && <DesignStudio navigate={navigate}/>} {route === "checkout" && <Checkout navigate={navigate}/>} {route === "dashboard" && <Dashboard/>} {route === "admin" && <Dashboard admin/>}<Footer navigate={navigate}/></div>;
}
