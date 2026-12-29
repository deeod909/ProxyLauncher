# ProxyLauncher 4.0 Alpha 8.0

[Скачать выпуск для Windows x64](https://github.com/deeod909/ProxyLauncher/releases/tag/v4.0.0-alpha.8.0) · [Предыдущие версии](https://github.com/deeod909/ProxyLauncher/releases)

Встроенный sing-box направляет локальный прокси через Wi-Fi. Прямые правила, подключение к серверу и DNS ядра привязаны к адаптеру. Xray использует локальный вход sing-box. Внешний 3proxy не нужен. При отключении Wi-Fi ядро ждёт восстановления связи. Маршруты Windows и настройки системного прокси не меняются.

Параметры запуска работают с приложениями, которые поддерживают прокси. Лаунчер не перехватывает весь трафик процесса. Для Wi-Fi нужны IPv4 и действующий DNS IPv4.

- Новая установка — распакуйте полный архив win-x64 и запустите ProxyLauncher.exe.
- Alpha 7.0–7.2 — сделайте копию папки, закройте лаунчер через трей и распакуйте архив manual в папку с ProxyLauncher.exe с заменой файлов. Переносить личные настройки не требуется. Предыдущий закрытый ключ недоступен, поэтому этот переход выполняется вручную.
- Адаптер выбирается в разделе «Подключение → Сеть». Если выбран автоматический режим, нужен один подключённый адаптер Wi-Fi.

[Инструкция](current/README.txt) · [Публикация](publication/README.md) · [Код](current/Desktop/resources/app)

[Electron](https://github.com/electron/electron) · [sing-box](https://github.com/SagerNet/sing-box/tree/v1.14.11) · [Xray-core](https://github.com/XTLS/Xray-core) · [Re:filter](https://github.com/1andrevich/Re-filter-lists). Лицензии включены в полную сборку.
