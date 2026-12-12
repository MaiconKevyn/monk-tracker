// Native calendar requests survive app termination. Only explicit opt-in asks for permission.
#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>
#define NAPI_VERSION 8
#include <node_api.h>

static UNUserNotificationCenter *center;
static NSString *queueFile;
static NSMutableDictionary *queue;
static NSString *metricsPath;
static NSMutableDictionary *totals;
static void tally(NSString *id, NSString *action) {
    NSString *key = [action stringByAppendingString:id];
    totals[key] = @([totals[key] integerValue] + 1);
    [totals writeToFile:metricsPath atomically:YES];
    [[NSFileManager defaultManager] setAttributes:@{NSFilePosixPermissions:@0600} ofItemAtPath:metricsPath error:NULL];
}
static int permissionState = -1;
static NSString * const category = @"monk.habit";

static NSString *identifier(NSDictionary *job) {
    return [NSString stringWithFormat:@"monk.%@.%@",job[@"id"],job[@"day"]];
}
static void persistQueue(void) {
    NSData *bytes = [NSJSONSerialization dataWithJSONObject:queue options:0 error:NULL];
    if ([bytes writeToFile:queueFile atomically:YES])
        [[NSFileManager defaultManager] setAttributes:@{NSFilePosixPermissions:@0600} ofItemAtPath:queueFile error:NULL];
}

@interface MonkDelegate : NSObject<UNUserNotificationCenterDelegate>
@end
@implementation MonkDelegate
- (void)userNotificationCenter:(UNUserNotificationCenter *)sender
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completion {
    completion(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound);
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)sender
 didReceiveNotificationResponse:(UNNotificationResponse *)response
         withCompletionHandler:(void (^)(void))completion {
    UNNotificationRequest *request = response.notification.request;
    NSDictionary *job = request.content.userInfo;
    if (![request.content.categoryIdentifier isEqual:category]) { completion(); return; }
    dispatch_async(dispatch_get_main_queue(), ^{
        if ([response.actionIdentifier isEqual:@"done"]) {
            NSString *session = [[NSUUID UUID] UUIDString];
            queue[session] = @{@"session":session,@"id":job[@"id"],@"day":job[@"day"]};
            persistQueue();
        } else if ([response.actionIdentifier isEqual:@"later"]) {
            NSDate *later = [NSDate dateWithTimeIntervalSinceNow:600];
            if ([[NSCalendar currentCalendar] isDateInToday:later]) {
                tally(job[@"id"],@"later.");
                UNNotificationTrigger *trigger = [UNTimeIntervalNotificationTrigger triggerWithTimeInterval:600 repeats:NO];
                [sender addNotificationRequest:[UNNotificationRequest requestWithIdentifier:[identifier(job) stringByAppendingString:@".later"]
                    content:request.content trigger:trigger] withCompletionHandler:nil];
            }
        }
        completion();
    });
}
@end
static MonkDelegate *delegate;

static NSString *argument(napi_env env,napi_callback_info info) {
    size_t size = 1, len = 0;
    napi_value value;
    napi_get_cb_info(env,info,&size,&value,NULL,NULL);
    if (!size || napi_get_value_string_utf8(env,value,NULL,0,&len) != napi_ok) return @"";
    NSMutableData *bytes = [NSMutableData dataWithLength:len+1];
    napi_get_value_string_utf8(env,value,bytes.mutableBytes,len+1,&len);
    return [[NSString alloc] initWithBytes:bytes.bytes length:len encoding:NSUTF8StringEncoding];
}
static napi_value start(napi_env env,napi_callback_info info) {
    queueFile = argument(env,info);
    metricsPath = [[queueFile stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"reminder-counts.plist"];
    totals = [NSMutableDictionary dictionaryWithContentsOfFile:metricsPath] ?: [NSMutableDictionary dictionary];
    NSData *bytes = [NSData dataWithContentsOfFile:queueFile];
    queue = bytes ? [NSJSONSerialization JSONObjectWithData:bytes options:NSJSONReadingMutableContainers error:NULL] : nil;
    if (![queue isKindOfClass:[NSMutableDictionary class]]) queue = [NSMutableDictionary dictionary];
    center = [UNUserNotificationCenter currentNotificationCenter];
    delegate = [MonkDelegate new];
    center.delegate = delegate;
    NSArray *actions = @[
        [UNNotificationAction actionWithIdentifier:@"done" title:@"Concluir" options:UNNotificationActionOptionForeground],
        [UNNotificationAction actionWithIdentifier:@"later" title:@"Adiar 10 min" options:0]];
    [center setNotificationCategories:[NSSet setWithObject:[UNNotificationCategory categoryWithIdentifier:category
        actions:actions intentIdentifiers:@[] options:0]]];
    return NULL;
}
static napi_value request(napi_env env,napi_callback_info info) {
    permissionState = -1;
    [center requestAuthorizationWithOptions:UNAuthorizationOptionAlert | UNAuthorizationOptionSound
        completionHandler:^(BOOL ok,NSError *err){
            dispatch_async(dispatch_get_main_queue(),^{ permissionState = ok && !err ? 1 : 0; });
        }];
    return NULL;
}
static napi_value state(napi_env env,napi_callback_info info) {
    napi_value value;
    napi_create_int32(env,permissionState,&value);
    return value;
}
static napi_value events(napi_env env,napi_callback_info info) {
    NSData *bytes = [NSJSONSerialization dataWithJSONObject:queue.allValues options:0 error:NULL];
    napi_value value;
    napi_create_string_utf8(env,bytes.bytes,bytes.length,&value);
    return value;
}
static napi_value metrics(napi_env env,napi_callback_info info) {
    NSString *id = argument(env,info);
    NSString *out = [NSString stringWithFormat:@"%ld,%ld",
        (long)[totals[[@"done." stringByAppendingString:id]] integerValue],
        (long)[totals[[@"later." stringByAppendingString:id]] integerValue]];
    napi_value value;
    napi_create_string_utf8(env,out.UTF8String,NAPI_AUTO_LENGTH,&value);
    return value;
}
static napi_value ack(napi_env env,napi_callback_info info) {
    NSString *session = argument(env,info);
    if (queue[session]) tally(queue[session][@"id"],@"done.");
    [queue removeObjectForKey:session];
    persistQueue();
    return NULL;
}
static NSUInteger generation;
static napi_value schedule(napi_env env,napi_callback_info info) {
    NSData *bytes = [argument(env,info) dataUsingEncoding:NSUTF8StringEncoding];
    NSDictionary *batch = [NSJSONSerialization JSONObjectWithData:bytes options:0 error:NULL];
    if (![batch isKindOfClass:[NSDictionary class]]) return NULL;
    NSSet *active = [NSSet setWithArray:batch[@"active"]];
    NSMutableDictionary *wanted = [NSMutableDictionary dictionary];
    for (NSDictionary *job in batch[@"jobs"]) wanted[identifier(job)] = job;
    NSUInteger version = ++generation;
    [center getPendingNotificationRequestsWithCompletionHandler:^(NSArray<UNNotificationRequest *> *pending) {
        dispatch_async(dispatch_get_main_queue(),^{
            if (version != generation) return;
            NSMutableArray *cancel = [NSMutableArray array];
            for (UNNotificationRequest *old in pending) {
                if (![old.content.categoryIdentifier isEqual:category]) continue;
                NSString *key = old.identifier;
                if ([key hasSuffix:@".later"] && [active containsObject:identifier(old.content.userInfo)]) continue;
                if (!wanted[key]) [cancel addObject:key];
                else if ([old.content.userInfo isEqual:wanted[key]]) [wanted removeObjectForKey:key];
            }
            [center removePendingNotificationRequestsWithIdentifiers:cancel];
            for (NSString *key in wanted) {
                NSDictionary *job = wanted[key];
                NSArray *date = [job[@"day"] componentsSeparatedByString:@"-"];
                NSArray *time = [job[@"at"] componentsSeparatedByString:@":"];
                if (date.count != 3 || time.count != 2) continue;
                NSDateComponents *parts = [NSDateComponents new];
                parts.year = [date[0] integerValue]; parts.month = [date[1] integerValue]; parts.day = [date[2] integerValue];
                parts.hour = [time[0] integerValue]; parts.minute = [time[1] integerValue];
                UNMutableNotificationContent *content = [UNMutableNotificationContent new];
                content.title = job[@"name"]; content.body = @"Lembrete do diário"; content.userInfo = job;
                content.categoryIdentifier = category; content.sound = [UNNotificationSound defaultSound];
                UNNotificationTrigger *trigger = [UNCalendarNotificationTrigger triggerWithDateMatchingComponents:parts repeats:NO];
                [center addNotificationRequest:[UNNotificationRequest requestWithIdentifier:key content:content trigger:trigger]
                    withCompletionHandler:^(NSError *error) { if (error) NSLog(@"Monk: falha ao agendar aviso (%ld)",(long)error.code); }];
            }
        });
    }];
    [center getDeliveredNotificationsWithCompletionHandler:^(NSArray<UNNotification *> *delivered){
        dispatch_async(dispatch_get_main_queue(),^{
            if (version != generation) return;
            for (UNNotification *notice in delivered) {
                UNNotificationRequest *req = notice.request;
                if ([req.content.categoryIdentifier isEqual:category] && ![active containsObject:identifier(req.content.userInfo)])
                    [center removeDeliveredNotificationsWithIdentifiers:@[req.identifier]];
            }
        });
    }];
    return NULL;
}
#define METHOD(name) {#name,NULL,name,NULL,NULL,NULL,napi_default,NULL}
NAPI_MODULE_INIT() {
    napi_property_descriptor methods[] = {METHOD(start),METHOD(request),METHOD(state),METHOD(schedule),METHOD(events),METHOD(ack),METHOD(metrics)};
    napi_define_properties(env,exports,sizeof(methods)/sizeof(methods[0]),methods);
    return exports;
}
