// 생성: 2026-11-27 13:02 KST
import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import Header from '@/components/Header';
import './globals.css';

export const metadata: Metadata = {
  title: '공정한 퀴즈 대회',
  description: '출제자가 대회를 열고 응시자가 제한 시간 안에 문항을 푸는 퀴즈 대회',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-white text-zinc-900">
        <Header />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
