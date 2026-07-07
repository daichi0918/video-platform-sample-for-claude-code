import Link from "next/link";
import { CourseForm } from "@/components/admin/CourseForm";
import { createCourseAction } from "../actions";

/**
 * New course form. On success `createCourseAction` inserts the course and
 * redirects to its editor (/admin/courses/[id]); on invalid input the form
 * re-renders with the server-side field errors and keeps the entered values.
 */
export default function NewCoursePage() {
  return (
    <div className="container page page--narrow">
      <nav className="breadcrumbs mono" aria-label="パンくず">
        <Link href="/admin/courses">コース一覧</Link>
        <span aria-hidden="true">/</span>
        <span>新規コース</span>
      </nav>

      <header className="admin-masthead">
        <p className="eyebrow eyebrow--brand">コース管理</p>
        <h1>新規コース作成</h1>
        <p className="admin-meta">
          タイトル・説明・価格・公開状態を入力してコースを作成します。
        </p>
      </header>

      <div className="panel">
        <CourseForm
          mode="create"
          action={createCourseAction}
          initial={{ title: "", description: "", price: "", published: false }}
        />
      </div>
    </div>
  );
}
