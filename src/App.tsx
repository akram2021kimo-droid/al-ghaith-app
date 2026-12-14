  const handleCheckForAppUpdate = useCallback(async () => {
    if (checkingUpdate) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify('يرجى الاتصال بالإنترنت للتحقق من وجود تحديثات', 'error');
      return;
    }

    setCheckingUpdate(true);

    // المدير يتجاوز شرط التحديث للمستخدمين ويبدأ التحديث مباشرة دون شرط
    if (!isAdmin) {
      let updatesEnabled = false;
      try {
        updatesEnabled = await fetchAppUpdatesEnabled();
      } catch {
        notify('يرجى الاتصال بالإنترنت للتحقق من وجود تحديثات', 'error');
        setCheckingUpdate(false);
        return;
      }

      if (!updatesEnabled) {
        setCheckingUpdate(false);
        notify('لا يوجد تحديث، أنت الآن في آخر إصدار', 'info');
        return;
      }
    }

    notify('جاري تحديث التطبيق إلى أحدث إصدار...', 'info', 4000);
    setShowSideMenu(false);

    try {
      let activatedUpdate = false;
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        const waitForInstalling = (reg: ServiceWorkerRegistration) =>
          new Promise<ServiceWorker | null>((resolve) => {
            const sw = reg.installing;
            if (!sw) {
              resolve(reg.waiting);
              return;
            }
            const timer = window.setTimeout(() => resolve(reg.waiting), 8000);
            sw.addEventListener('statechange', () => {
              if (sw.state === 'installed') {
                window.clearTimeout(timer);
                resolve(reg.waiting || sw);
              } else if (sw.state === 'redundant') {
                window.clearTimeout(timer);
                resolve(null);
              }
            });
          });

        for (const registration of registrations) {
          await registration.update().catch(() => {});
          const waitingWorker =
            registration.waiting || (await waitForInstalling(registration));
          if (waitingWorker) {
            activatedUpdate = true;
            await new Promise<void>((resolve) => {
              let settled = false;
              const done = () => {
                if (!settled) {
                  settled = true;
                  resolve();
                }
              };
              navigator.serviceWorker.addEventListener('controllerchange', done, {
                once: true,
              });
              window.setTimeout(done, 1500);
              waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            });
          }
        }
      }

      // تحديث ملفات التطبيق الثابتة فقط دون مسح بيانات المحاسبة في localStorage أو IndexedDB
      if (!activatedUpdate && typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // المتابعة لإعادة التحميل لجلب أحدث ملفات التطبيق أونلاين
    } finally {
      setCheckingUpdate(false);
      window.setTimeout(() => {
        window.location.reload();
      }, 650);
    }
  }, [checkingUpdate, isAdmin, notify]);
