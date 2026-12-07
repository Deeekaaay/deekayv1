// src/utils/emailService.js
import emailjs from "@emailjs/browser";
import { EMAIL_CONFIG } from "../config/emailConfig";

export const verifyContactSubmission = async ({
  name,
  email,
  message,
  website,
  turnstileToken,
  elapsedMs,
  clientMeta,
}) => {
  const response = await fetch("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      email,
      message,
      website,
      turnstileToken,
      elapsedMs,
      clientMeta,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) {
    throw new Error(
      data?.error || "Verification failed. Please check your details and try again.",
    );
  }

  return data;
};

export const sendEmail = async (formData) => {
  if (!formData.name || !formData.email || !formData.message) {
    throw new Error("Please fill out all fields before sending!");
  }

  const emailParams = {
    name: formData.name.trim(),
    email: formData.email.trim(),
    message: formData.message.trim(),
  };

  try {
    return await emailjs.send(
      EMAIL_CONFIG.SERVICE_ID,
      EMAIL_CONFIG.TEMPLATE_ID,
      emailParams,
      EMAIL_CONFIG.USER_ID,
    );
  } catch (error) {
    console.error("EmailJS Error:", error);
    throw new Error("Failed to send your message. Please try again.");
  }
};
