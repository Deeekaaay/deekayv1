// src/components/MainContent.js
import React, { useEffect, useRef, useState } from "react";
import "./MainContent.css";
import ExperienceCard from "../cards/ExperienceCard";
import ProjectCard from "../cards/ProjectCard";
import CertificationsSection from "../certifications/CertificationsSection";
import ArcusHero from "./ArcusHero";
import { sendEmail, verifyContactSubmission } from "../../utils/emailService";
import { collectVisitorMetadata } from "../../utils/tracking";
import { TURNSTILE_SITE_KEY } from "../../config/emailConfig";
import { useData } from "../../context/DataContext";
import Section from "./Section";
import { SECTION_OBSERVER_OPTIONS } from "../../config/constants";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const MainContent = ({ onSectionChange }) => {
  const [activeSection, setActiveSection] = useState("about");
  const [showEarlierWork, setShowEarlierWork] = useState(false);
  const { experience, projects } = useData();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    message: "",
    website: "",
  });
  const [submitStatus, setSubmitStatus] = useState("idle");
  const [submitMessage, setSubmitMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileError, setTurnstileError] = useState("");

  const turnstileContainerRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);
  const formLoadedAtRef = useRef(Date.now());

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return undefined;

    let cancelled = false;
    let pollTimer = null;

    const renderWidget = () => {
      if (
        cancelled ||
        !turnstileContainerRef.current ||
        turnstileWidgetIdRef.current !== null ||
        !window.turnstile
      ) {
        return false;
      }

      turnstileWidgetIdRef.current = window.turnstile.render(
        turnstileContainerRef.current,
        {
          sitekey: TURNSTILE_SITE_KEY,
          action: "contact",
          theme: "auto",
          callback: (token) => {
            setTurnstileToken(token);
            setTurnstileError("");
          },
          "expired-callback": () => {
            setTurnstileToken("");
          },
          "error-callback": () => {
            setTurnstileToken("");
            setTurnstileError(
              "Verification widget failed to load. Please refresh the page and try again.",
            );
          },
        },
      );
      return true;
    };

    if (!renderWidget()) {
      let attempts = 0;
      pollTimer = window.setInterval(() => {
        attempts += 1;
        if (renderWidget()) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        } else if (attempts >= 75) {
          window.clearInterval(pollTimer);
          pollTimer = null;
          setTurnstileError(
            "Verification widget could not load. Please disable blockers or refresh and try again.",
          );
        }
      }, 200);
    }

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (turnstileWidgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, []);

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleContactSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim();
    const trimmedMessage = formData.message.trim();

    if (trimmedName.length < 2) {
      setSubmitStatus("error");
      setSubmitMessage("Please enter your name (at least 2 characters).");
      return;
    }

    if (!EMAIL_RE.test(trimmedEmail)) {
      setSubmitStatus("error");
      setSubmitMessage("Please enter a valid email address.");
      return;
    }

    if (trimmedMessage.length < 10) {
      setSubmitStatus("error");
      setSubmitMessage("Please enter a message of at least 10 characters.");
      return;
    }

    if (!turnstileToken) {
      setSubmitStatus("error");
      setSubmitMessage("Please complete the human verification challenge first.");
      return;
    }

    setSubmitStatus("loading");
    setSubmitMessage("");

    try {
      await verifyContactSubmission({
        name: trimmedName,
        email: trimmedEmail,
        message: trimmedMessage,
        website: formData.website,
        turnstileToken,
        elapsedMs: Date.now() - formLoadedAtRef.current,
        clientMeta: collectVisitorMetadata(),
      });

      const result = await sendEmail({
        name: trimmedName,
        email: trimmedEmail,
        message: trimmedMessage,
      });

      if (result.status === 200) {
        setSubmitStatus("success");
        setSubmitMessage(
          "Thank you for reaching out. Your message has been sent successfully, and I will get back to you shortly.",
        );
        setFormData({ name: "", email: "", message: "", website: "" });
        formLoadedAtRef.current = Date.now();
      } else {
        setSubmitStatus("error");
        setSubmitMessage(
          "We encountered an issue sending your message. Please try again later.",
        );
      }
    } catch (error) {
      setSubmitStatus("error");
      setSubmitMessage(
        error?.message ||
          "We encountered an issue sending your message. Please try again later.",
      );
    } finally {
      // Turnstile tokens are single-use; reset after every submission attempt.
      if (turnstileWidgetIdRef.current !== null && window.turnstile) {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      }
      setTurnstileToken("");
    }
  };

  // Featured = showFirst flag from sheet; fallback = tags.length > 5
  const featuredProjects = React.useMemo(() => {
    if (!projects.data) return [];
    return projects.data.filter(
      (p) => p.showFirst || (p.tags && p.tags.length > 5)
    );
  }, [projects.data]);

  const earlierProjects = React.useMemo(() => {
    if (!projects.data) return [];
    return projects.data.filter(
      (p) => !p.showFirst && !(p.tags && p.tags.length > 5)
    );
  }, [projects.data]);

  useEffect(() => {
    const handleSectionChange = (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id);
          onSectionChange(entry.target.id);
        }
      });
    };

    const observer = new IntersectionObserver(
      handleSectionChange,
      SECTION_OBSERVER_OPTIONS,
    );
    const sections = document.querySelectorAll("section");
    sections.forEach((section) => observer.observe(section));

    return () => observer.disconnect();
  }, [onSectionChange]);

  return (
    <main className="content text-main">
      <Section
        id="about"
        title="Hello."
        className="about-section"
        activeSection={activeSection}
      >
        <div className="about-intro">
          <p>
            I'm a <strong>Full-Stack Software Engineer</strong> based in
            Melbourne. I founded and solo-engineered{" "}
            <strong>ArcusVision</strong> — a live AI productivity SaaS — from a
            blank repo to a live product, handling
            architecture, APIs, cloud infra, and CI/CD entirely alone. I don't
            just build features. I ship products.
          </p>
        </div>

        <div className="about-content">
          <article>
            <p>
              3+ years of commercial experience across IoT platforms, distributed
              backend systems, and AI-integrated SaaS. At{" "}
              <strong>AquaTerra</strong> I led a backend architecture revamp for
              a Node.js IoT system on AWS. At <strong>Avasoft</strong> I built
              TypeScript and Go APIs that lifted assessment accuracy by 25%. I
              move fast across the stack and I leave things better than I found
              them.
            </p>
          </article>
          <article>
            <p>
              Finishing a <strong>Master's in Information Technology</strong> at{" "}
              <strong>RMIT Melbourne</strong> — Full-Stack, Cloud, and DevOps.
              Available for full-time Software Engineering roles in Melbourne
              from mid-2026. If you're building something that needs to scale
              and ship, let's talk.
            </p>
          </article>
        </div>
      </Section>

      <ArcusHero />

      <Section id="experience" title="Experience" activeSection={activeSection}>
        {experience.loading ? (
          <div className="loading">Loading experience...</div>
        ) : experience.error ? (
          <div className="error">{experience.error}</div>
        ) : experience.data.length === 0 ? (
          <div className="empty">No experience data found.</div>
        ) : (
          experience.data.map((exp) => (
            <ExperienceCard key={exp.title} {...exp} />
          ))
        )}
      </Section>

      <Section id="projects" title="Projects" activeSection={activeSection}>
        {projects.loading ? (
          <div className="loading">Loading projects...</div>
        ) : projects.error ? (
          <div className="error">{projects.error}</div>
        ) : projects.data.length === 0 ? (
          <div className="empty">No project data found.</div>
        ) : (
          <>
            {featuredProjects.map((project) => (
              <ProjectCard key={project.title} {...project} />
            ))}
            {earlierProjects.length > 0 && (
              <div className="earlier-work">
                <button
                  className="earlier-work-toggle"
                  onClick={() => setShowEarlierWork((s) => !s)}
                >
                  {showEarlierWork
                    ? "Hide earlier work"
                    : `Show ${earlierProjects.length} earlier project${
                        earlierProjects.length !== 1 ? "s" : ""
                      }`}
                </button>
                {showEarlierWork &&
                  earlierProjects.map((project) => (
                    <ProjectCard key={project.title} {...project} />
                  ))}
              </div>
            )}
          </>
        )}
      </Section>

      <Section
        id="certifications"
        title="Certifications"
        activeSection={activeSection}
      >
        <CertificationsSection />
      </Section>

      <Section id="contact" title="Contact" activeSection={activeSection}>
        <p className="text-muted">
          Have a role or project you want to talk through? Drop me a message
          and I'll get back to you fast.
        </p>
        <form id="contact-form" className="flex flex-col gap-2 p-medium" onSubmit={handleContactSubmit}>
          <div className="hp-field" aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input
              type="text"
              id="website"
              name="website"
              value={formData.website}
              onChange={handleFormChange}
              tabIndex={-1}
              autoComplete="off"
            />
          </div>
          <input
            type="text"
            id="name"
            name="name"
            value={formData.name}
            onChange={handleFormChange}
            placeholder="Your Name"
            minLength={2}
            maxLength={100}
            required
            className="p-small m-small rounded"
          />
          <input
            type="email"
            id="email"
            name="email"
            value={formData.email}
            onChange={handleFormChange}
            placeholder="Your Email"
            maxLength={254}
            required
            className="p-small m-small rounded"
          />
          <textarea
            id="message"
            name="message"
            value={formData.message}
            onChange={handleFormChange}
            rows="5"
            placeholder="Your Message"
            minLength={10}
            maxLength={5000}
            required
            className="p-small m-small rounded"
          ></textarea>

          {TURNSTILE_SITE_KEY && (
            <div className="turnstile-wrapper">
              <div ref={turnstileContainerRef} />
            </div>
          )}

          {turnstileError && (
            <div className="contact-status error" role="alert">
              {turnstileError}
            </div>
          )}

          {submitStatus === "success" && (
            <div className="contact-status success" role="status">
              {submitMessage}
            </div>
          )}
          {submitStatus === "error" && (
            <div className="contact-status error" role="alert">
              {submitMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={
              submitStatus === "loading" ||
              (Boolean(TURNSTILE_SITE_KEY) && !turnstileToken)
            }
            className="rounded disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitStatus === "loading" ? "Sending..." : "Send"}
          </button>
        </form>
      </Section>
    </main>
  );
};

export default MainContent;
