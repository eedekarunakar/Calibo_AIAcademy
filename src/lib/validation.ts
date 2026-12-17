import { z } from "zod";
export const passwordSchema = z
  .string()
  .min(8)
  .max(72)
  .regex(/[A-Za-z]/, "Include a letter.")
  .regex(/[0-9]/, "Include a number.")
  .regex(/[^A-Za-z0-9]/, "Include a symbol.");
export const id = z.uuid();
const text = z.string().trim().min(1).max(500);
const date = z.iso.date();
export const schemas = {
  user: z
    .object({
      id: id.optional(),
      name: text,
      email: z.email().transform((s) => s.toLowerCase()),
      role: z.enum(["TRAINER", "STUDENT"]),
      code: z.string().trim().max(500).default(""),
      phone: z.string().trim().min(1, "Phone number is required.").max(30),
      specialization: z.string().max(200).default(""),
      password: passwordSchema.optional(),
      active: z.boolean().default(true),
    })
    .strict(),
  batch: z
    .object({
      id: id.optional(),
      name: text,
      course: text,
      start_date: date,
      end_date: date,
      status: z.enum(["ACTIVE", "CLOSED"]).default("ACTIVE"),
      reason: z.string().max(500).optional(),
    })
    .strict(),
  member: z
    .object({
      batch_id: id,
      user_id: id,
      remove: z.boolean().default(false),
      is_primary: z.boolean().default(false),
      reason: z.string().max(500).optional(),
    })
    .strict(),
  session: z
    .object({
      id: id.optional(),
      batch_id: id,
      trainer_id: id,
      topic: text,
      description: z.string().max(5000).default(""),
      session_date: date,
      start_time: z.string().regex(/^\d{2}:\d{2}$/),
      end_time: z.string().regex(/^\d{2}:\d{2}$/),
      reason: z.string().max(500).optional(),
    })
    .strict(),
  sessionStatus: z
    .object({
      id,
      status: z.enum(["COMPLETED", "CANCELLED"]),
      covered_notes: z.string().max(5000).default(""),
      reason: z.string().max(500).optional(),
    })
    .strict(),
  attendance: z
    .object({
      batch_id: id,
      date,
      reason: z.string().max(500).optional(),
      records: z
        .array(
          z
            .object({
              student_id: id,
              status: z.enum(["PRESENT", "ABSENT", "LEAVE"]),
            })
            .strict(),
        )
        .min(1)
        .max(200),
    })
    .strict(),
  leave: z
    .object({ leave_type: text, from_date: date, to_date: date, reason: text })
    .strict(),
  leaveDecision: z
    .object({
      id,
      status: z.enum(["APPROVED", "REJECTED", "CANCELLED"]),
      comment: z.string().max(500).default(""),
    })
    .strict(),
  feedback: z
    .object({
      target_type: z.enum(["TRAINER", "STUDENT", "SESSION"]),
      target_id: id,
      rating: z.number().int().min(1).max(5),
      comment: text,
    })
    .strict(),
  announcement: z
    .object({
      title: text,
      body: z.string().trim().min(1).max(5000),
      audience: z.enum(["ALL", "ADMIN", "TRAINER", "STUDENT", "BATCH"]),
      batch_id: id.nullable().default(null),
    })
    .strict(),
  problem: z
    .object({
      batch_id: id,
      title: text,
      statement: z.string().min(1).max(20000),
      sample_input: z.string().max(5000).default(""),
      sample_output: z.string().max(5000).default(""),
      languages: z
        .array(z.enum(["python", "javascript", "c", "cpp", "java"]))
        .min(1),
      due_at: z.iso.datetime({ offset: true }),
      test_cases: z
        .array(
          z
            .object({
              input: z.string().max(5000),
              expected_output: z.string().max(5000),
            })
            .strict(),
        )
        .min(1)
        .max(10),
    })
    .strict(),
  code: z
    .object({
      problem_id: id,
      language: z.enum(["python", "javascript", "c", "cpp", "java"]),
      source_code: z.string().min(1).max(50000),
      input: z.string().max(5000).default(""),
      submit: z.boolean().default(false),
    })
    .strict(),
  review: z
    .object({ id, score: z.number().min(0).max(100), comment: text })
    .strict(),
  stock: z
    .object({
      id: id.optional(),
      name: text,
      category: text,
      unit: text,
      opening_qty: z.number().int().min(0).max(1000000).default(0),
      min_level: z.number().int().min(0).max(1000000),
    })
    .strict(),
  stockTransaction: z
    .object({
      item_id: id,
      type: z.enum(["RECEIVED", "ISSUED"]),
      quantity: z.number().int().min(1).max(1000000),
      txn_date: date,
      party: text,
      remarks: text,
    })
    .strict(),
  profile: z
    .object({
      phone: z.string().max(30),
      photo_url: z.union([z.literal(""), z.url().startsWith("https://")]),
    })
    .strict(),
};
