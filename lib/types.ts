import type { Department } from "./departments";

export type Item = {
  id: string;
  name: string;
  brand: string | null;
  department: Department;
  quantity: number;
  photo_url: string | null;
  created_at: string;
  updated_at: string;
};
