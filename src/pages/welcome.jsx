
import {
  ShieldCheck,
  ArrowRight,
  Cloud,
  Activity,
  FileChartColumn,
  Database
} from 'lucide-react'

export default function Welcome({ onEnter }) {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">

      {/* Header */}
      <header className="flex items-center justify-between px-8 py-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2 text-white">
            <ShieldCheck size={28} />
          </div>
          <span className="text-xl font-bold">
            BackupGuard
          </span>
        </div>

        <span className="text-sm font-semibold text-slate-500">
          SOUTHLAND RUBBER
        </span>
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-8 py-20 md:grid-cols-2">

        <div>
          <span className="mb-5 inline-block rounded-full bg-blue-100 px-4 py-2 text-sm font-semibold text-blue-700">
            BACKUP MONITORING SYSTEM
          </span>

          <h1 className="mb-6 text-4xl font-bold leading-tight md:text-6xl">
            Protect Your Data.
            <span className="block text-blue-600">
              Monitor With Confidence.
            </span>
          </h1>

          <p className="mb-8 max-w-xl leading-8 text-slate-500">
            ระบบตรวจสอบและติดตามสถานะข้อมูลสำรอง
            ช่วยตรวจสอบความผิดปกติของขนาดไฟล์
            และติดตามประวัติการสำรองข้อมูลขององค์กร
          </p>

          <button
            onClick={onEnter}
            className="group flex items-center gap-3 rounded-xl bg-blue-600 px-7 py-4 font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:-translate-y-1 hover:bg-blue-700"
          >
            เข้าสู่ระบบ BackupGuard
            <ArrowRight className="transition group-hover:translate-x-1" />
          </button>
        </div>

        {/* Illustration */}
        <div className="relative">
          <div className="absolute -inset-5 rounded-3xl bg-blue-200/40 blur-3xl" />

          <div className="relative rounded-3xl border border-slate-200 bg-white p-8 shadow-2xl">
            <div className="mb-8 flex items-center justify-between">
              <h2 className="font-bold">Backup Overview</h2>
              <Activity className="text-blue-600" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                { title: 'Backup Sources', value: 'Active', icon: Cloud },
                { title: 'Monitoring', value: 'Running', icon: Activity },
                { title: 'Data Protection', value: 'Enabled', icon: ShieldCheck },
                { title: 'Reports', value: 'Available', icon: FileChartColumn }
              ].map((item) => {
                const Icon = item.icon

                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-slate-100 bg-slate-50 p-5"
                  >
                    <Icon className="mb-4 text-blue-600" size={25} />
                    <p className="text-sm text-slate-500">{item.title}</p>
                    <p className="mt-1 font-bold">{item.value}</p>
                  </div>
                )
              })}
            </div>

            <div className="mt-5 flex items-center gap-3 rounded-xl bg-blue-50 p-4">
              <Database className="text-blue-600" />
              <div>
                <p className="font-semibold text-blue-900">
                  BackupGuard Protection
                </p>
                <p className="text-xs text-blue-600">
                  Backup monitoring and reporting
                </p>
              </div>
            </div>
          </div>
        </div>

      </section>

      {/* Features */}
      <section className="mx-auto grid max-w-7xl gap-5 px-8 pb-16 md:grid-cols-3">
        {[
          {
            icon: Cloud,
            title: 'Backup Sources',
            detail: 'ติดตามข้อมูลจากแหล่งจัดเก็บข้อมูล'
          },
          {
            icon: Activity,
            title: 'Size Monitoring',
            detail: 'ตรวจสอบความเปลี่ยนแปลงของขนาดไฟล์'
          },
          {
            icon: FileChartColumn,
            title: 'Reports & Analytics',
            detail: 'สรุปและรายงานผลการตรวจสอบ'
          }
        ].map((item) => {
          const Icon = item.icon

          return (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl"
            >
              <Icon className="mb-4 text-blue-600" size={30} />
              <h3 className="mb-2 font-bold">{item.title}</h3>
              <p className="text-sm text-slate-500">{item.detail}</p>
            </div>
          )
        })}
      </section>

      <footer className="border-t border-slate-200 py-6 text-center text-sm text-slate-400">
        © {new Date().getFullYear()} BackupGuard. All rights reserved.
      </footer>

    </main>
  )
}
