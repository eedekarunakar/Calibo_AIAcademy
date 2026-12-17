import Link from "next/link";
import Image from "next/image";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  Braces,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  GraduationCap,
  Layers,
  Lightbulb,
  LogIn,
  MessagesSquare,
  Plus,
  School,
  ShieldCheck,
  Sparkles,
  Target,
  Workflow,
} from "lucide-react";
import styles from "./landing.module.css";
export const metadata = {
  title: "Calibo AI Academy · Learn. Build. Apply.",
  description:
    "Develop practical AI skills through applied learning, business innovation and hands-on experimentation. Explore Calibo AI Academy and access your academy workspace.",
};
const program = "https://calibo.com/ai-academy/";
export default function Landing() {
  return (
    <div className={styles.page}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={`${styles.container} ${styles.headerInner}`}>
          <Link href="/" aria-label="Calibo AI Academy home">
            <Image
              className={styles.logo}
              src="/calibo-ai-academy-logo.png"
              width={311}
              height={108}
              alt="Calibo AI Academy"
              priority
            />
          </Link>
          <nav className={styles.nav} aria-label="Main navigation">
            <a href="#learning">The academy</a>
            <a href="#pathways">Who it’s for</a>
            <a href="#workspace">Learning workspace</a>
            <a href="#questions">FAQs</a>
          </nav>
          <div className={styles.headerActions}>
            <Link className={styles.loginLink} href="/workspace">
              <LogIn size={15} />
              Academy login
            </Link>
            <a
              className={styles.button}
              href={program}
              target="_blank"
              rel="noreferrer"
            >
              Explore program
              <ArrowUpRight size={15} />
            </a>
          </div>
        </div>
      </header>
      <section className={styles.hero} id="main">
        <div className={`${styles.container} ${styles.heroGrid}`}>
          <div>
            <div className={styles.eyebrow}>
              LEARN WITH PURPOSE. BUILD WITH CONFIDENCE.
            </div>
            <h1>
              Build your future.
              <br />
              Make it <em>AI.</em>
            </h1>
            <p>
              A place for curious minds to become capable builders. Connect
              practical AI learning with business thinking and hands-on
              experimentation.
            </p>
            <div className={styles.heroActions}>
              <a href="#learning" className={styles.button}>
                Discover the academy
                <ArrowRight size={17} />
              </a>
              <Link
                href="/workspace"
                className={`${styles.button} ${styles.outline}`}
              >
                Enter your workspace
                <ArrowUpRight size={17} />
              </Link>
            </div>
            <div className={styles.heroNote}>
              <ShieldCheck size={15} />
              Industry-connected learning. Real-world application.
            </div>
          </div>
          <div
            className={styles.heroVisual}
            aria-label="Learning journey: define a problem, build a solution, apply your skills"
          >
            <div className={styles.orbit} />
            <span className={styles.spark}>✦</span>
            <div className={styles.visualWindow}>
              <div className={styles.windowHeader}>
                <i />
                <i />
                <i />
                <span>YOUR NEXT CHAPTER / AI PRACTITIONER</span>
              </div>
              <div className={styles.windowBody}>
                <div className={styles.projectLabel}>
                  FROM CURIOSITY TO CAPABILITY
                </div>
                <h3>Ideas become possibilities.</h3>
                <div className={styles.flowSteps}>
                  <div className={styles.flowNode}>
                    <Lightbulb size={22} />
                    Define
                  </div>
                  <ArrowRight size={13} />
                  <div className={styles.flowNode}>
                    <Braces size={22} />
                    Build
                  </div>
                  <ArrowRight size={13} />
                  <div className={styles.flowNode}>
                    <Sparkles size={22} />
                    Apply
                  </div>
                </div>
                <div className={styles.codeBlock}>
                  <b>while</b> curious:
                  <br />
                  &nbsp;&nbsp;learn(<span>"something new"</span>)<br />
                  &nbsp;&nbsp;build(<span>"something meaningful"</span>)
                </div>
                <div className={styles.windowFooter}>
                  <span>
                    <CheckCircle2 size={11} />A mindset for making
                  </span>
                  <span>∞ possibilities</span>
                </div>
              </div>
            </div>
            <div className={`${styles.floatCard} ${styles.floatTop}`}>
              <span className={styles.floatIcon}>
                <GraduationCap size={22} />
              </span>
              <div>
                <strong>Learn by doing</strong>
                <small>Think. Experiment. Create.</small>
              </div>
            </div>
            <div className={`${styles.floatCard} ${styles.floatBottom}`}>
              <span className={styles.floatIcon}>
                <Workflow size={21} />
              </span>
              <div>
                <strong>Connect the dots</strong>
                <small>From an idea to an AI solution</small>
              </div>
            </div>
            <span className={styles.tinySquare} />
          </div>
        </div>
      </section>
      <div className={styles.topicStrip}>
        <div className={`${styles.container} ${styles.topics}`}>
          <span>A world of skills to explore</span>
          <strong>Artificial intelligence</strong>
          <i />
          <strong>Machine learning</strong>
          <i />
          <strong>Generative AI</strong>
          <i />
          <strong>RAG & agents</strong>
        </div>
      </div>
      <section className={styles.section} id="learning">
        <div className={styles.container}>
          <div className={styles.sectionHeading}>
            <div>
              <div className={styles.eyebrow}>THE CALIBO APPROACH</div>
              <h2>
                Learn the skills.
                <br />
                Understand the possibilities.
              </h2>
            </div>
            <p>
              Three connected foundations help turn technical knowledge into
              solutions that matter.
            </p>
          </div>
          <div className={styles.engineGrid}>
            <article className={styles.engineCard}>
              <span>01 / LEARN</span>
              <div className={styles.engineIcon}>
                <BookOpen size={24} />
              </div>
              <h3>
                Applied AI
                <br />
                curriculum
              </h3>
              <p>
                Explore AI, machine learning, GenAI, RAG, agents and deployment
                through applied work.
              </p>
              <div className={styles.tag}>
                <Check size={13} />
                Build your technical foundation
              </div>
            </article>
            <article className={styles.engineCard}>
              <span>02 / CONNECT</span>
              <div className={styles.engineIcon}>
                <Target size={24} />
              </div>
              <h3>
                Business Innovation
                <br />
                Methodology
              </h3>
              <p>
                Frame business problems, choose useful use cases and connect
                solutions to measurable outcomes.
              </p>
              <div className={styles.tag}>
                <Check size={13} />
                Start with the right questions
              </div>
            </article>
            <article className={styles.engineCard}>
              <span>03 / CREATE</span>
              <div className={styles.engineIcon}>
                <Code2 size={24} />
              </div>
              <h3>
                Business Innovation
                <br />
                Sandbox
              </h3>
              <p>
                Experiment, build and validate solutions in a governed
                environment with industry mentorship.
              </p>
              <div className={styles.tag}>
                <Check size={13} />
                Put your ideas into practice
              </div>
            </article>
          </div>
        </div>
      </section>
      <section
        className={`${styles.section} ${styles.audienceSection}`}
        id="pathways"
      >
        <div className={`${styles.container} ${styles.audienceGrid}`}>
          <div className={styles.audienceIntro}>
            <div className={styles.eyebrow}>
              DIFFERENT STARTING POINTS. SHARED AMBITION.
            </div>
            <h2>
              Your next step
              <br />
              starts here.
            </h2>
            <p>
              For learners, educators and organizations ready to bring AI
              capability closer to real work.
            </p>
            <a
              href={program}
              className={styles.button}
              target="_blank"
              rel="noreferrer"
            >
              Find your pathway
              <ArrowUpRight size={16} />
            </a>
          </div>
          <div className={styles.audienceItems}>
            {[
              {
                icon: GraduationCap,
                title: "Learners & recent graduates",
                body: "Develop practical skills and a project portfolio.",
              },
              {
                icon: School,
                title: "Colleges & faculty",
                body: "Connect curriculum and teaching with industry practice.",
              },
              {
                icon: BriefcaseBusiness,
                title: "Enterprises & GCCs",
                body: "Engage with emerging talent and business-led AI learning.",
              },
            ].map((item) => (
              <article className={styles.audienceItem} key={item.title}>
                <span>
                  <item.icon size={23} />
                </span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </div>
                <ArrowUpRight size={19} />
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className={styles.section} id="workspace">
        <div className={styles.container}>
          <div className={styles.workspaceCard}>
            <div>
              <div className={styles.eyebrow}>ALREADY PART OF THE ACADEMY?</div>
              <h2>
                Your learning.
                <br />
                One connected workspace.
              </h2>
              <p>
                Know what’s next, keep track of your progress and make every
                learning day count. Your academy tools are a sign-in away.
              </p>
              <Link href="/workspace" className={styles.button}>
                Go to academy workspace
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className={styles.workspaceFeatures}>
              {[
                {
                  icon: Layers,
                  title: "Your batches",
                  body: "Your people. Your learning plan.",
                },
                {
                  icon: ClipboardCheck,
                  title: "Your progress",
                  body: "Attendance and sessions, together.",
                },
                {
                  icon: Code2,
                  title: "Your practice",
                  body: "Assignments and coding feedback.",
                },
                {
                  icon: MessagesSquare,
                  title: "Your connection",
                  body: "Updates, requests and feedback.",
                },
              ].map((item) => (
                <div key={item.title}>
                  <item.icon size={23} />
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className={styles.section} id="questions">
        <div className={`${styles.container} ${styles.faqGrid}`}>
          <div>
            <div className={styles.eyebrow}>A LITTLE MORE CLARITY</div>
            <h2>
              Good questions.
              <br />A great place to start.
            </h2>
            <p>
              Find full program details on the{" "}
              <a href={program} target="_blank" rel="noreferrer">
                official Calibo AI Academy website ↗
              </a>
              .
            </p>
          </div>
          <div className={styles.faqs}>
            {[
              {
                q: "Do I need prior AI experience?",
                a: "The program welcomes engineering learners with programming and mathematics foundations; prior AI experience is not required.",
              },
              {
                q: "How is the program delivered?",
                a: "The academy describes in-person cohorts, hands-on projects and industry-led master classes.",
              },
              {
                q: "How do I access the academy workspace?",
                a: "Use Academy login and the account provided by your administrator. New users change their temporary password at first sign-in.",
              },
              {
                q: "Where can I explore admission or partnership details?",
                a: "Visit the official program page for the latest information and to connect with the academy.",
              },
            ].map((item) => (
              <details key={item.q}>
                <summary>
                  {item.q}
                  <Plus size={18} />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className={styles.cta}>
        <div className={styles.container}>
          <div className={styles.eyebrow}>
            THE NEXT CHAPTER IS YOURS TO BUILD
          </div>
          <h2>
            Bring your curiosity.
            <br />
            Build something that matters.
          </h2>
          <a
            className={styles.button}
            href={program}
            target="_blank"
            rel="noreferrer"
          >
            Explore Calibo AI Academy
            <ArrowUpRight size={17} />
          </a>
        </div>
      </section>
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerInner}`}>
          <Link href="/" aria-label="Calibo AI Academy home">
            <Image
              className={styles.logo}
              src="/calibo-ai-academy-logo.png"
              width={311}
              height={108}
              alt="Calibo AI Academy"
            />
          </Link>
          <div className={styles.footerLinks}>
            <a href={program} target="_blank" rel="noreferrer">
              Official academy website
              <ArrowUpRight size={11} />
            </a>
            <Link href="/workspace">Academy login</Link>
            <a href="#questions">FAQs</a>
          </div>
          <small>
            © {new Date().getFullYear()} Calibo AI Academy. Learn. Build. Apply.
          </small>
        </div>
      </footer>
    </div>
  );
}
