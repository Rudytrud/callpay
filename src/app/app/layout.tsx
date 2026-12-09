import { AppNav } from '@/components/app/AppNav';
import { Footer } from '@/components/Footer';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppNav />
      <main id="main" className="mx-auto min-h-[70vh] max-w-[1320px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14">{children}</main>
      <Footer />
    </>
  );
}
