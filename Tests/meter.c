#include <sys/resource.h>
#include <libproc.h>
#include <mach/mach_time.h>
#include <stdlib.h>
#include <stdio.h>
#include <dlfcn.h>
int main(int argc,char **argv){
 mach_timebase_info_data_t tb; mach_timebase_info(&tb);
 int (*owner)(int) = dlsym(RTLD_DEFAULT, "responsibility_get_pid_responsible_for_pid");
 for (int i=1; i<argc;i++) {
  int pid=atoi(argv[i]); struct rusage_info_v4 r;
  if(proc_pid_rusage(pid,RUSAGE_INFO_V4,(rusage_info_t*)&r))continue;
  printf("%d %d %.5f %.5f %.6f\n",pid,owner?owner(pid):-1,r.ri_phys_footprint/1048576.,r.ri_resident_size/1048576.,(r.ri_user_time+r.ri_system_time)*(double)tb.numer/tb.denom/1e9);
 }
}
