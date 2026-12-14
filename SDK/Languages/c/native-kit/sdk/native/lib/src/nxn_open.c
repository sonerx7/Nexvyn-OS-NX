/* Nexvyn Native SDK - open, launch and the launch argument (nxn_sys.h, Nexvyn OS 1.5.4). Kit functions over weak host
 * imports, the same shape as nxn_thread_hint.c: in libnexvyn_window.a (NEXVYN_WINDOWED) they call the OS when it
 * exports the import and answer NXN_ERR_UNSUPPORTED on an older OS; the stand-alone library always answers
 * NXN_ERR_UNSUPPORTED (a full-screen .nro has no OS to open anything with). */
#include <nexvyn/nxn_sys.h>

#ifdef NEXVYN_WINDOWED
#pragma weak nxn_app_launch_host
#pragma weak nxn_os_open_host
#pragma weak nxn_launch_arg_get_host
#endif

nxn_result nxn_app_launch(const char* app_id, const char* arg) {
#ifdef NEXVYN_WINDOWED
    if (nxn_app_launch_host) return nxn_app_launch_host(app_id, arg);
#endif
    (void)app_id;
    (void)arg;
    return NXN_ERR_UNSUPPORTED;
}

nxn_result nxn_os_open(const char* path_or_url) {
#ifdef NEXVYN_WINDOWED
    if (nxn_os_open_host) return nxn_os_open_host(path_or_url);
#endif
    (void)path_or_url;
    return NXN_ERR_UNSUPPORTED;
}

int nxn_launch_arg_get(char* buf, size_t cap) {
#ifdef NEXVYN_WINDOWED
    if (nxn_launch_arg_get_host) return nxn_launch_arg_get_host(buf, cap);
#endif
    if (buf && cap) buf[0] = 0;
    return NXN_ERR_UNSUPPORTED;
}
